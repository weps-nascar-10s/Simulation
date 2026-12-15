import type { DatasetIndex } from '../data/dataset.ts';
import type { PartyPreset } from '../domain/types.ts';
import type { AssaultOptions } from '../sim/assault.ts';
import { runPartyAssaultEstimate } from '../calc/partyScore.ts';
import type { CharacterRecord } from '../domain/types.ts';

export interface AssaultOptimizationOptions {
  season: number;
  bossIndex: number;
  timeLimit?: number;
  stunUptime?: number;
  resistance?: number;
  enemyDef?: number;
  skillLevel?: number;
  skillUses?: number;
  rotationTimes?: number[];
  maxSkillsPerCharacter?: number;
  mode?: 'trial' | 'adversity';
}

export interface OptimizedSkillChoice {
  characterIndex: number;
  characterId: string;
  skillMoveId: string;
  skillName: string;
  skillLevel: number;
  uses: number;
  coefficient: number;
}

export interface AssaultOptimizationResult {
  bestScore: number;
  bestRotationTime: number;
  bestTotalDamage: number;
  skills: OptimizedSkillChoice[];
  evaluated: number;
}

function skillCoefficient(move: CharacterRecord['skillMoves'][number], level: number): number {
  const base = move.basePercent + move.growthPercent * (level - 1);
  return base;
}

export function optimizeAssaultParty(
  index: DatasetIndex,
  preset: PartyPreset,
  options: AssaultOptimizationOptions,
): AssaultOptimizationResult {
  const timeLimit = options.timeLimit ?? 180;
  const skillLevel = options.skillLevel ?? 12;
  const skillUsesCandidates = options.skillUses ? [options.skillUses] : [1, 2, 3];
  const rotationTimes = options.rotationTimes ?? [5, 8, 10, 12, 15, 18, 20, 24, 30, 40, 60];
  const maxSkills = options.maxSkillsPerCharacter ?? Number.POSITIVE_INFINITY;

  const party = index.charactersByGameId; // not used directly
  void party;

  // Resolve party snapshot to get character records
  const partySnapshot = preset;
  const characterIds = partySnapshot.characters.map((c) => c.characterId);

  const skillCandidates = characterIds.map((id, characterIndex) => {
    const record = index.characters.get(id);
    if (!record) return [];
    const moves = record.skillMoves
      .filter((m) => m.basePercent > 0)
      .sort((a, b) => b.basePercent - a.basePercent)
      .slice(0, Number.isFinite(maxSkills) ? maxSkills : undefined);
    return moves.flatMap((move) =>
      skillUsesCandidates.map((uses) => ({
        characterIndex,
        characterId: id,
        move,
        uses,
        coefficient: skillCoefficient(move, skillLevel) * uses,
      })),
    );
  });

  // Cartesian product
  let combinations: Array<Array<(typeof skillCandidates)[number][number]>> = [[]];
  for (const candidates of skillCandidates) {
    const next: Array<Array<(typeof skillCandidates)[number][number]>> = [];
    for (const combo of combinations) {
      for (const candidate of candidates) {
        next.push([...combo, candidate]);
      }
    }
    combinations = next;
  }

  let best: AssaultOptimizationResult = {
    bestScore: -1,
    bestRotationTime: rotationTimes[0] ?? 20,
    bestTotalDamage: 0,
    skills: [],
    evaluated: 0,
  };

  for (const combo of combinations) {
    const minRotation = Math.max(
      1,
      combo.reduce((sum, c) => sum + (c.move.durationSec ?? 5), 0),
    );
    const candidateRotations = rotationTimes.filter((value) => value >= minRotation);
    const rotationsToTry = candidateRotations.length > 0 ? candidateRotations : [minRotation];
    for (const rotationTime of rotationsToTry) {
      const optionsList: AssaultOptions[] = combo.map((c) => ({
        season: options.season,
        bossIndex: options.bossIndex,
        characterIndex: c.characterIndex,
        skillCoefficient: c.coefficient,
        skillMove: {
          id: c.move.id,
          name: c.move.name,
          level: skillLevel,
          uses: c.uses,
        },
        rotationTime,
        timeLimit,
        stunUptime: options.stunUptime ?? 1,
        resistance: options.resistance ?? 0,
        enemyDef: options.enemyDef,
        mode: options.mode ?? 'trial',
      }));

      try {
        const { summary } = runPartyAssaultEstimate(index, preset, optionsList);
        best.evaluated += 1;
        if (summary.totalScore > best.bestScore) {
          best = {
            bestScore: summary.totalScore,
            bestRotationTime: rotationTime,
            bestTotalDamage: summary.totalDamage,
            skills: combo.map((c) => ({
              characterIndex: c.characterIndex,
              characterId: c.characterId,
              skillMoveId: c.move.id,
              skillName: c.move.name,
              skillLevel,
              uses: c.uses,
              coefficient: c.coefficient,
            })),
            evaluated: best.evaluated,
          };
        }
      } catch {
        // skip invalid combos
      }
    }
  }

  return best;
}
