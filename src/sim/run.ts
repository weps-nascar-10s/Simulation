import type { DatasetIndex } from '../data/dataset.ts';
import type { EnemyRecord, PartyPreset } from '../domain/types.ts';
import type { ElementKey, StatBlock } from '../core/stats.ts';
import { resolvePartySnapshot } from '../calc/preset.ts';
import { battleResult, createBattleState, enemyFromRecord, runBattle } from '../combat/battle.ts';
import { FIXTURE_ACTIONS } from '../combat/actions.ts';
import type { BattleResult } from '../combat/types.ts';
import { GreedyDamagePolicy, ScriptedPolicy, type BattlePolicy } from '../ai/policies.ts';
import { DAMAGE_SCORE_RULE, TIME_SCORE_RULE, scoreBattle } from '../score/model.ts';

export type PolicyName = 'scripted' | 'greedy';

export interface SimulationOptions {
  /** Enemy card id, variant id or name query. */
  enemy: string;
  level: number;
  timeLimit: number;
  policy: PolicyName;
  maxActions?: number;
}

export interface SimulationOutput {
  party: {
    id: string;
    name: string;
    warnings: string[];
    characters: Array<{
      characterId: string;
      characterName: string;
      element: ElementKey;
      level: number;
      townStats: StatBlock;
      engine: { id: string; name: string; refinement: number } | null;
      enginePassive: { name: string; refinement: number; appliedEffects: number; description: string } | null;
      fourPieceEffects: string[];
      warnings: string[];
    }>;
  };
  enemy: {
    id: string;
    gameId: string;
    variantId: number;
    name: string;
    kind: string;
    rarity: number;
    category: string;
    level: number;
    hp: number;
    def: number;
    maxDaze: number | null;
    resistance: Record<string, number>;
    weakness: ElementKey[];
    synthetic: false;
  };
  actions: 'fixture';
  policy: string;
  battle: BattleResult;
  scores: {
    damage: { ruleId: string; score: number; maxScore: number; verified: boolean };
    time: { ruleId: string; score: number; maxScore: number; verified: boolean };
  };
}

export function findEnemy(enemies: EnemyRecord[], query: string): EnemyRecord {
  const direct = enemies.find((e) => e.id === query || e.gameId === query || String(e.variantId) === query);
  if (direct) return direct;
  const needle = query.trim().toLowerCase();
  if (!needle) throw new Error('Enemy query is empty');
  const matches = enemies.filter(
    (e) => e.name.toLowerCase().includes(needle) || (e.names.ko ?? '').toLowerCase().includes(needle),
  );
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new Error(`Unknown enemy "${query}". Check the enemy list for card ids.`);
  const exact = matches.filter((e) => e.name.toLowerCase() === needle);
  if (exact.length === 1) return exact[0]!;
  const choices = matches.slice(0, 10).map((e) => `${e.gameId} (${e.name})`).join(', ');
  throw new Error(`Ambiguous enemy "${query}". Use a card id: ${choices}${matches.length > 10 ? ', ...' : ''}`);
}

function makePolicy(name: PolicyName): BattlePolicy {
  if (name === 'scripted') return new ScriptedPolicy();
  if (name === 'greedy') return new GreedyDamagePolicy();
  throw new Error(`Unknown policy "${String(name)}". Use scripted or greedy.`);
}

export function runSimulation(index: DatasetIndex, preset: PartyPreset, options: SimulationOptions): SimulationOutput {
  if (!Number.isFinite(options.timeLimit) || options.timeLimit <= 0) throw new Error('Time limit must be positive');
  if (!Number.isFinite(options.level)) throw new Error('Enemy level must be a number');
  const maxActions = options.maxActions ?? 200;
  if (!Number.isInteger(maxActions) || maxActions < 1) throw new Error('maxActions must be a positive integer');

  const party = resolvePartySnapshot(index, preset);
  const enemyRecord = findEnemy([...index.enemies.values()], options.enemy);
  const policy = makePolicy(options.policy);
  const profile = enemyFromRecord(enemyRecord, options.level);
  const initial = createBattleState(party, profile, { timeLimit: options.timeLimit });
  const final = runBattle(initial, (state) => policy.choose(state, FIXTURE_ACTIONS), FIXTURE_ACTIONS, maxActions);
  const result = battleResult(final);
  const damageScore = scoreBattle(result, DAMAGE_SCORE_RULE);
  const timeScore = scoreBattle(result, TIME_SCORE_RULE);

  return {
    party: {
      id: party.presetId,
      name: party.presetName,
      warnings: party.warnings,
      characters: party.characters.map((c) => ({
        characterId: c.characterId,
        characterName: c.characterName,
        element: c.element,
        level: c.level,
        townStats: c.townStats,
        engine: c.engine ? { id: c.engine.id, name: c.engine.name, refinement: c.engine.refinement } : null,
        enginePassive: c.enginePassive
          ? {
              name: c.enginePassive.name,
              refinement: c.enginePassive.refinement,
              appliedEffects: c.enginePassive.effects.length,
              description: c.enginePassive.description,
            }
          : null,
        fourPieceEffects: c.fourPieceEffects,
        warnings: c.warnings,
      })),
    },
    enemy: {
      id: enemyRecord.id,
      gameId: enemyRecord.gameId,
      variantId: enemyRecord.variantId,
      name: enemyRecord.name,
      kind: enemyRecord.kind,
      rarity: enemyRecord.rarity,
      category: enemyRecord.category,
      level: profile.level,
      hp: profile.hp,
      def: profile.def,
      maxDaze: profile.maxDaze ?? null,
      resistance: profile.resistance ?? {},
      weakness: enemyRecord.weakness,
      synthetic: false,
    },
    actions: 'fixture',
    policy: policy.name,
    battle: result,
    scores: {
      damage: { ruleId: damageScore.ruleId, score: damageScore.score, maxScore: damageScore.maxScore, verified: damageScore.verified },
      time: { ruleId: timeScore.ruleId, score: timeScore.score, maxScore: timeScore.maxScore, verified: timeScore.verified },
    },
  };
}
