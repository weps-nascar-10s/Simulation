import type { ElementKey, ProfessionKey, StatKey } from '../core/stats.ts';
import type { SourceRef } from '../core/source.ts';

export interface LocalizedName {
  en: string;
  ko?: string;
  zh?: string;
  ja?: string;
}

export type SkillSlot = 'basic' | 'dodge' | 'special' | 'chain' | 'assist';

export const SKILL_SLOTS: SkillSlot[] = ['basic', 'dodge', 'special', 'chain', 'assist'];

/** Raw Enka property map kept verbatim for recalculation and auditing. */
export type RawPropMap = Record<string, number>;

export interface CharacterSkillText {
  slot: SkillSlot;
  name: string;
  description: string;
  element: ElementKey | null;
  hitType: string | null;
}

export interface CharacterSkillHit {
  /** Source skill parameter id, kept for auditing. */
  id: string;
  name: string;
  /** Damage multiplier at skill level 1, in percent of ATK. */
  basePercent: number;
  /** Added percent per skill level above 1. */
  growthPercent: number;
  /** Daze multiplier at skill level 1, in percent. */
  baseDaze: number | null;
  /** Added daze percent per skill level above 1. */
  growthDaze: number | null;
}

export interface CharacterSkillMove {
  /** Stable id from the first damage parameter, e.g. zzz:skill:1021001. */
  id: string;
  slot: SkillSlot;
  name: string;
  hits: CharacterSkillHit[];
  /** Sum of hit basePercent values. */
  basePercent: number;
  /** Sum of hit growthPercent values. */
  growthPercent: number;
  /** Highest supported skill level: 12 base + 4 from Mindscape Cinema. */
  maxLevel: number;
  /** ZSim measured animation length in ticks (60 ticks ~= 1 second), when available. */
  durationTicks?: number | null;
  /** ZSim measured animation length in seconds, when available. */
  durationSec?: number | null;
  /** Energy consumed by the move. */
  energyCost?: number;
  /** Energy gained by the move. */
  energyGain?: number;
  /** Energy threshold required to use the move. */
  energyThreshold?: number;
  /** Decibel consumed by the move. */
  decibelCost?: number;
  /** Decibel gained by the move. */
  decibelGain?: number;
  /** Decibel threshold required to use the move. */
  decibelThreshold?: number;
  /** Fever gained by the move. */
  feverGain?: number;
  /** Swap cancel time in ticks. */
  swapCancelTicks?: number;
  /** Maximum repeat count. */
  maxRepeatTimes?: number;
  /** Whether the move can be used immediately. */
  doImmediately?: boolean;
}

export interface CharacterCoreLevel {
  level: number;
  names: string[];
  descriptions: string[];
}

export interface CharacterMindscape {
  level: number;
  name: string;
  description: string;
}

export interface CharacterRecord {
  id: string;
  gameId: number;
  names: LocalizedName;
  rarity: 3 | 4;
  element: ElementKey;
  profession: ProfessionKey;
  faction: string | null;
  baseProps: RawPropMap;
  growthProps: RawPropMap;
  promotionProps: RawPropMap[];
  coreEnhancementProps: RawPropMap[];
  /** Nanoka level-breakthrough table used as an independent check. */
  levelBreakthrough: Array<{ phase: number; levelMax: number; hp: number; atk: number; def: number }>;
  skills: CharacterSkillText[];
  /** Damage multipliers parsed from the Nanoka skill parameter table. */
  skillMoves: CharacterSkillMove[];
  coreLevels: CharacterCoreLevel[];
  mindscapes: CharacterMindscape[];
  recommendedDiscSets: number[];
  sources: SourceRef[];
}

export interface EngineScalingTable {
  /** rarity -> level (0-60) -> multiplier in raw 1/10000 units. */
  levels: Record<string, number[]>;
  /** rarity -> breakthrough level -> multiplier in raw 1/10000 units. */
  stars: Record<string, Record<string, { main: number; secondary: number }>>;
}

export interface EnginePassiveLevel {
  refinement: number;
  description: string;
  /** Unconditional effects parsed from the description. Conditional parts are not included. */
  effects: EffectDefinition[];
}

export interface EnginePassive {
  name: string;
  levels: EnginePassiveLevel[];
}

export interface EngineRecord {
  id: string;
  gameId: number;
  names: LocalizedName;
  rarity: number;
  profession: ProfessionKey;
  mainStatPropertyId: number | null;
  secondaryPropertyId: number | null;
  /** Base ATK at max level (Lv.60), verified from two sources when available. */
  baseAtkMax: number;
  /** Lv.1 base ATK from the Enka store (used for scaling). */
  mainStatBase: number;
  secondaryStat: StatKey | null;
  secondaryRaw: number;
  secondaryText: string | null;
  /** Refinement 1 passive description, kept for display compatibility. */
  effectText: string | null;
  passive: EnginePassive | null;
  sources: SourceRef[];
}

export interface DiscSetRecord {
  id: string;
  gameId: number;
  names: LocalizedName;
  twoPieceText: string;
  fourPieceText: string;
  /** Unconditional 2-piece stats, from Enka Suits.SetBonusProps. */
  twoPieceStats: Partial<Record<StatKey, number>>;
  sources: SourceRef[];
}

export interface DiscItemRecord {
  id: string;
  gameId: number;
  setId: string;
  slot: number;
  rarity: number;
}

export interface EnemyCurve {
  /** Multiplier curve indexed by level - 1, in 1/10000 display units. */
  values: number[];
  ratio: number;
}

export interface EnemyCurves {
  hp: EnemyCurve;
  attack: EnemyCurve;
  defence: EnemyCurve;
  stun: EnemyCurve;
}

export interface EnemyRecord {
  id: string;
  gameId: string;
  /** Primary internal monster id used by the source for this card. */
  variantId: number;
  name: string;
  names: LocalizedName;
  rarity: number;
  category: string;
  kind: string;
  tags: string[];
  /** Elements the enemy is weak to (negative resistance). */
  weakness: ElementKey[];
  /** Level at which baseHp/baseAtk/baseDef/baseDaze are stored. */
  level: number;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  baseDaze: number;
  /** Damage resistance per element, 0 = neutral, 0.2 = 20% resistance, -0.2 = 20% weakness. */
  resistance: Partial<Record<ElementKey, number>>;
  /** Level scaling curves. stat(level) = base * values[level - 1] / ratio. */
  curves: EnemyCurves;
  sources: SourceRef[];
  synthetic: boolean;
}

export type EffectTrigger =
  | 'always'
  | 'battle_start'
  | 'attack_hit'
  | 'crit_hit'
  | 'dodge_counter'
  | 'ex_special'
  | 'switch_in'
  | 'assist'
  | 'stun'
  | 'ultimate'
  | 'anomaly_trigger'
  | 'enemy_defeated';

export type EffectTarget = 'self' | 'party' | 'active' | 'enemy';

export type EffectOperation = 'flat' | 'percent' | 'multiplier';

export type StackRule = 'none' | 'refresh' | 'stack' | 'independent';

export interface EffectDefinition {
  effect_id: string;
  display_name: string;
  source_type: 'character' | 'engine' | 'disc' | 'enemy' | 'content' | 'manual';
  source_id: string;
  effect_type: 'buff' | 'debuff' | 'neutral';
  target_stat: StatKey | 'dmgBonus' | 'anomalyDmgBonus' | 'resPen' | 'defIgnore' | 'stunDmgBonus';
  /** When set, a dmgBonus applies only to this damage element. */
  target_element?: ElementKey;
  magnitude: number;
  operation: EffectOperation;
  target: EffectTarget;
  trigger: EffectTrigger;
  condition: string | null;
  duration_sec: number | null;
  max_stacks: number;
  stack_rule: StackRule;
  refresh_rule: 'refresh' | 'extend' | 'none';
  priority: number;
  source_reference: string;
  verification_status: 'verified' | 'unverified' | 'estimated';
}

export interface PresetDisc {
  slot: 1 | 2 | 3 | 4 | 5 | 6;
  setId: string | null;
  rarity: 2 | 3 | 4;
  level: number;
  mainStat: { stat: StatKey; value: number } | null;
  subStats: Array<{ stat: StatKey; value: number }>;
  /** Where the numbers came from: user input, reference table, or a test fixture. */
  statOrigin: 'user_input' | 'reference_table' | 'fixture';
}

export interface CharacterPreset {
  characterId: string;
  level: number;
  ascension: number;
  coreLevel: number;
  skillLevels: Record<SkillSlot, number>;
  engineId: string | null;
  engineLevel: number;
  engineRefinement: number;
  discs: PresetDisc[];
  manualEffects: EffectDefinition[];
}

export interface PartyPreset {
  id: string;
  name: string;
  characters: CharacterPreset[];
  createdAt?: string;
  updatedAt?: string;
}

export interface DatasetManifest {
  dataset_version: string;
  game_version: string;
  generated_at: string;
  sources: Record<string, { collected_at: string; url: string; sha256?: string }>;
  counts: Record<string, number>;
}
