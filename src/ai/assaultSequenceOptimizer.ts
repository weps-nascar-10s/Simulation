import type { DatasetIndex } from '../data/dataset.ts';
import type { PartyPreset } from '../domain/types.ts';
import { resolvePartySnapshot } from '../calc/preset.ts';
import { runAssaultEstimate } from '../sim/assault.ts';
import { findAssaultBoss } from '../score/assault.ts';
import { scoreAssaultDamage } from '../score/assault.ts';
import type { AssaultOptions } from '../sim/assault.ts';

export interface SequenceSkillChoice {
  characterIndex: number;
  characterId: string;
  skillMoveId: string;
  skillName: string;
  skillLevel: number;
  uses: number;
}

export interface SequenceOptimizationResult {
  bestScore: number;
  bestTotalDamage: number;
  bestTime: number;
  sequence: SequenceSkillChoice[];
  evaluated: number;
}

interface SearchState {
  time: number;
  energy: number[];
  decibel: number;
  lastActor: number | null;
  repeats: Map<string, number>;
  damage: number;
  sequence: SequenceSkillChoice[];
}

function skillDamage(
  index: DatasetIndex,
  preset: PartyPreset,
  characterIndex: number,
  move: PartyPreset['characters'][number] extends never ? never : any,
  skillLevel: number,
  duration: number,
  stunUptime: number,
  season: number,
  bossIndex: number,
): number {
  const opts: AssaultOptions = {
    season,
    bossIndex,
    characterIndex,
    skillCoefficient: (move.basePercent + move.growthPercent * (skillLevel - 1)) * 100,
    skillMove: { id: move.id, name: move.name, level: skillLevel, uses: 1 },
    rotationTime: Math.max(0.1, duration),
    timeLimit: Math.max(0.1, duration),
    stunUptime,
    mode: 'trial',
  };
  const result = runAssaultEstimate(index, preset, opts);
  return result.damage.perRotation;
}

export function optimizeAssaultSequence(
  index: DatasetIndex,
  preset: PartyPreset,
  options: {
    season: number;
    bossIndex: number;
    timeLimit?: number;
    stunUptime?: number;
    skillLevel?: number;
    beamWidth?: number;
  },
): SequenceOptimizationResult {
  const timeLimit = options.timeLimit ?? 180;
  const skillLevel = options.skillLevel ?? 12;
  const stunUptime = options.stunUptime ?? 1;
  const beamWidth = options.beamWidth ?? 64;
  const boss = findAssaultBoss(index.assault, options.season, options.bossIndex);
  const thresholds = index.assault.score.thresholds;
  const snapshot = resolvePartySnapshot(index, preset);
  const energyRegen = snapshot.characters.map((c) => c.townStats.energyRegen || 1.2);

  const damageCache = new Map<string, number>();
  function damageFor(characterIndex: number, move: any): number {
    const key = `${characterIndex}:${move.id}`;
    const cached = damageCache.get(key);
    if (cached !== undefined) return cached;
    const duration = Math.max(0.5, move.durationSec ?? 5);
    const value = skillDamage(index, preset, characterIndex, move, skillLevel, duration, stunUptime, options.season, options.bossIndex);
    damageCache.set(key, value);
    return value;
  }

  const movesByCharacter = snapshot.characters.map((c, ci) => {
    const record = index.characters.get(c.characterId);
    if (!record) return [];
    return record.skillMoves.filter((m) => m.basePercent > 0);
  });

  let beam: SearchState[] = [
    {
      time: 0,
      energy: energyRegen.map(() => 120),
      decibel: 0,
      lastActor: null,
      repeats: new Map(),
      damage: 0,
      sequence: [],
    },
  ];
  let evaluated = 0;
  let best: SequenceOptimizationResult = {
    bestScore: 0,
    bestTotalDamage: 0,
    bestTime: 0,
    sequence: [],
    evaluated: 0,
  };

  while (beam.length > 0) {
    const nextStates: SearchState[] = [];
    for (const state of beam) {
      let expanded = false;
      for (let ci = 0; ci < movesByCharacter.length; ci += 1) {
        const record = index.characters.get(snapshot.characters[ci]!.characterId);
        if (!record) continue;
        for (const move of movesByCharacter[ci]!) {
          const repeatKey = `${ci}:${move.id}`;
          const repeats = state.repeats.get(repeatKey) ?? 0;
          if (repeats >= (move.maxRepeatTimes ?? 1)) continue;
          const cost = move.energyCost ?? 0;
          const isUltimate = /ultimate/i.test(move.name);
          const decibelCost = isUltimate ? Math.max(move.decibelCost ?? 0, 3000) : (move.decibelCost ?? 0);
          const decibelThreshold = isUltimate ? Math.max(move.decibelThreshold ?? 0, 3000) : (move.decibelThreshold ?? 0);
          if (state.energy[ci]! < cost) continue;
          if (state.decibel < decibelCost || state.decibel < decibelThreshold) continue;
          const rawDuration = move.durationSec ?? 5;
          const duration = Math.max(0.5, rawDuration);
          const swapPenalty =
            state.lastActor !== null && state.lastActor !== ci ? (move.swapCancelTicks ?? 0) / 60 : 0;
          const totalDuration = duration + swapPenalty;
          if (state.time + totalDuration > timeLimit) continue;
          expanded = true;
          evaluated += 1;
          const newEnergy = [...state.energy];
          newEnergy[ci] =
            newEnergy[ci]! - cost + (move.energyGain ?? 0) + energyRegen[ci]! * totalDuration;
          if (newEnergy[ci]! > 120) newEnergy[ci] = 120;
          const newDecibel =
            state.decibel - decibelCost + (move.decibelGain ?? 0) + (move.feverGain ?? 0);
          const cappedDecibel = newDecibel > 3000 ? 3000 : newDecibel;
          const newRepeats = new Map(state.repeats);
          newRepeats.set(repeatKey, repeats + 1);
          const dmg = damageFor(ci, move);
          const choice: SequenceSkillChoice = {
            characterIndex: ci,
            characterId: record.id,
            skillMoveId: move.id,
            skillName: move.name,
            skillLevel,
            uses: 1,
          };
          const nextState: SearchState = {
            time: state.time + totalDuration,
            energy: newEnergy,
            decibel: cappedDecibel,
            lastActor: ci,
            repeats: newRepeats,
            damage: state.damage + dmg,
            sequence: [...state.sequence, choice],
          };
          nextStates.push(nextState);
          if (nextState.damage > best.bestTotalDamage) {
            best = {
              bestScore: scoreAssaultDamage(nextState.damage, boss.hp, index.assault, thresholds).score,
              bestTotalDamage: nextState.damage,
              bestTime: nextState.time,
              sequence: nextState.sequence,
              evaluated,
            };
          }
        }
      }
      if (!expanded) {
        if (state.damage > best.bestTotalDamage) {
          best = {
            bestScore: scoreAssaultDamage(state.damage, boss.hp, index.assault, thresholds).score,
            bestTotalDamage: state.damage,
            bestTime: state.time,
            sequence: state.sequence,
            evaluated,
          };
        }
      }
    }
    if (nextStates.length === 0) break;
    nextStates.sort((a, b) => b.damage - a.damage);
    beam = nextStates.slice(0, beamWidth);
  }

  return best;
}
