import type { ElementKey, StatBlock } from '../core/stats.ts';
import type { ActiveEffect } from '../effects/engine.ts';
import type { SkillSlot } from '../domain/types.ts';

export type BattleStatus = 'running' | 'won' | 'lost' | 'timeout';

export type ActionType = 'basic' | 'dodgeCounter' | 'exSpecial' | 'chain' | 'ultimate' | 'assist';

export interface ActionDefinition {
  id: string;
  name: string;
  slot: SkillSlot | 'ultimate';
  type: ActionType;
  element: ElementKey;
  durationSec: number;
  cooldownSec: number;
  energyCost: number;
  energyGain: number;
  /** Total ATK multiplier of all hits, e.g. 1.84 for 184%. */
  atkMultiplier: number;
  hits: number;
  /** Total daze applied to the main target. */
  daze: number;
  /** Anomaly buildup applied per hit to the enemy. */
  anomalyBuildup: number;
  /**
   * Anomaly damage coefficient for one trigger, e.g. 0.0635 for 6.35%.
   * When omitted, the legacy `anomalyDamageMultiplier` model is used.
   */
  anomalyMultiplier?: number;
  notes?: string;
}

export interface Combatant {
  index: number;
  characterId: string;
  name: string;
  element: ElementKey;
  townStats: StatBlock;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  energyRegen: number;
  activeEffects: ActiveEffect[];
  cooldowns: Record<string, number>;
}

/** Anomaly buildup per element. A missing key means zero. */
export type AnomalyGauges = Partial<Record<ElementKey, number>>;

export interface EnemyState {
  id: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  def: number;
  /** Elemental resistance, fraction. */
  resistance: Partial<Record<ElementKey, number>>;
  daze: number;
  maxDaze: number;
  stunnedUntil: number;
  anomalyBuildup: AnomalyGauges;
  anomalyThreshold: number;
  anomalyCount: number;
}

export interface BattleLogEntry {
  time: number;
  type: 'action' | 'damage' | 'stun' | 'anomaly' | 'status' | 'energy';
  message: string;
  actorIndex?: number;
  value?: number;
  /** Element of the damage. Present on damage and anomaly entries. */
  element?: ElementKey;
}

export interface BattleState {
  time: number;
  timeLimit: number;
  status: BattleStatus;
  combatants: Combatant[];
  activeIndex: number;
  enemy: EnemyState;
  log: BattleLogEntry[];
  totalDamage: number;
  actionCount: number;
  config: CombatConfig;
}

export interface CombatConfig {
  /** Enemy DEF constant in the mitigation formula. 794 from the public assault calculator. */
  defConstant: number;
  /** Damage multiplier while the enemy is stunned. Unverified placeholder. */
  stunDamageMultiplier: number;
  /** Stun duration in seconds. Unverified placeholder. */
  stunDurationSec: number;
  /** Energy regeneration per second per 1.0 Energy Regen. Unverified placeholder. */
  energyPerRegenPerSec: number;
  /** Max energy for every agent. */
  maxEnergy: number;
  /** Anomaly threshold. */
  anomalyThreshold: number;
  /** Anomaly burst damage as a fraction of ATK. */
  anomalyDamageMultiplier: number;
  /** If true, damage uses expected crit value instead of a random roll. */
  deterministicCrit: boolean;
}

export const DEFAULT_COMBAT_CONFIG: CombatConfig = {
  defConstant: 794,
  stunDamageMultiplier: 1.5,
  stunDurationSec: 6,
  energyPerRegenPerSec: 1,
  maxEnergy: 120,
  anomalyThreshold: 1000,
  anomalyDamageMultiplier: 4.5,
  deterministicCrit: true,
};

export interface DamageBreakdown {
  element: ElementKey;
  atk: number;
  multiplier: number;
  base: number;
  dmgBonus: number;
  critMultiplier: number;
  defMultiplier: number;
  resMultiplier: number;
  stunMultiplier: number;
  /** PEN Ratio used after the stat snapshot, 0..1. */
  penRatio: number;
  /** Flat PEN used after the stat snapshot. */
  penFlat: number;
  total: number;
  crit: boolean;
}

export interface BattleResult {
  status: BattleStatus;
  time: number;
  timeLimit: number;
  totalDamage: number;
  enemyHpRemaining: number;
  actions: number;
  log: BattleLogEntry[];
  model: 'damage-v0';
}
