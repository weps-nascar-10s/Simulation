import type { DatasetIndex } from '../data/dataset.ts';
import type { PartyPreset } from '../domain/types.ts';
import type { ElementKey, StatBlock } from '../core/stats.ts';
import { emptyStats } from '../core/stats.ts';
import { resolvePartySnapshot } from '../calc/preset.ts';
import { createBattleState, enemyFromRecord } from '../combat/battle.ts';
import { calculateDamage } from '../combat/damage.ts';
import { DEFAULT_COMBAT_CONFIG, type ActionDefinition, type EnemyState } from '../combat/types.ts';
import type { ActiveEffect } from '../effects/engine.ts';
import type { EffectDefinition } from '../domain/types.ts';
import { findAssaultBoss, rankForScore, scoreAssaultDamage, type AssaultRank } from '../score/assault.ts';
import { activeAbilityEffectsForCharacter } from '../calc/abilityModifiers.ts';

export interface AssaultManualStats {
  atk: number;
  critRate: number;
  critDmg: number;
  /** Total DMG bonus as a fraction, e.g. 1.98 for +198%. */
  dmgBonus: number;
  penRatio: number;
  penFlat: number;
  anomalyMastery: number;
  /** Resistance shred as a fraction, e.g. 0.35 for 35%. */
  resPen: number;
  /** Enemy DEF reduction as a fraction, e.g. 0.41 for 41%. */
  defReduction: number;
  /** Extra stun damage multiplier, e.g. 0.6 for 150% -> 210%. */
  stunDmgBonus: number;
  element?: ElementKey;
  level?: number;
}

export interface AssaultOptions {
  season: number;
  bossIndex: number;
  /** 0..2 index inside the party preset. Ignored when manualStats is set. */
  characterIndex: number;
  /** Total skill coefficient in percent, e.g. 3850 for 3850%. */
  skillCoefficient: number;
  /** Optional source move when the coefficient comes from the character skill table. */
  skillMove?: { id: string; name: string; level: number; uses: number } | null;
  /** Seconds for one full rotation. */
  rotationTime: number;
  /** Default 180 seconds (Deadly Assault timer). */
  timeLimit?: number;
  /** 0..1 share of the rotation spent on a stunned enemy. */
  stunUptime?: number;
  /** Optional anomaly trigger coefficient in percent, e.g. 6.35. */
  anomalyCoefficient?: number;
  /** Enemy DEF. Default 952.8 from the public calculator example. */
  enemyDef?: number;
  /** Elemental resistance for the attacker's element. Default 0. */
  resistance?: number;
  /** Extra mechanic points. Damage score is capped at 60,000. */
  mechanicScore?: number;
  /** When set, use these stats instead of a party preset. */
  manualStats?: AssaultManualStats;
  /** Trial (격전) or Adversity (절망) mode. Adversity unlocks after 9 trial stars. */
  mode?: 'trial' | 'adversity';
}

export interface AssaultOutput {
  season: number;
  boss: { name: string; hp: number; def: number; defSource: 'user' | 'enemy_record' | 'default' };
  character: {
    index: number;
    id: string;
    name: string;
    element: ElementKey;
    level: number;
    atk: number;
    critRate: number;
    critDmg: number;
    penRatio: number;
    penFlat: number;
    anomalyMastery: number;
  };
  input: {
    skillCoefficient: number;
    skillMove: { id: string; name: string; level: number; uses: number } | null;
    rotationTime: number;
    timeLimit: number;
    stunUptime: number;
    anomalyCoefficient: number;
    enemyDef: number;
    enemyDefSource: 'user' | 'enemy_record' | 'default';
    resistance: number;
    mechanicScore: number;
    manual: boolean;
    mode: 'trial' | 'adversity';
  };
  damage: {
    perRotation: number;
    total: number;
    dps: number;
    rotations: number;
    clearTimeSec: number | null;
    breakdown: {
      atk: number;
      multiplier: number;
      base: number;
      dmgBonus: number;
      critMultiplier: number;
      defMultiplier: number;
      resMultiplier: number;
      stunMultiplier: number;
      anomalyDamage: number;
    };
  };
  score: {
    damageScore: number;
    mechanicScore: number;
    totalScore: number;
    maxDamageScore: number;
    rank: AssaultRank;
    barsCleared: number;
    partialBar: number;
    damageFraction: number;
    thresholds: { b: number; a: number; s: number };
  };
  assumptions: string[];
}

const DEFAULT_ENEMY_DEF = 952.8;

/**
 * Assault boss names that map to a Nanoka enemy record. The DEF is read at Lv.70.
 * This is a hint, not an official assault-mode DEF value.
 */
const BOSS_ENEMY_ALIASES: Record<string, string> = {
  쿠사리쿠: '40010',
  '쿠사리쿠(융합)': '40018',
  티폰: '30008',
  창조주: '40000',
  베스퍼: '40001',
  기르타: '40006',
  '기르타(변종)': '40008',
  '기르타(융합)': '40009',
  '퇴행변종(융합)': '40014',
  모독자: '30038',
  사냥꾼: '30041',
  프리스트: '30033',
  핀드: '30034',
  매듭: '40013',
  청소부: '40002',
  '레플 청소부': '40003',
  잔불: '40004',
  '잔불(융합)': '40011',
  브랑그: '30024',
  마리오: '30012',
  도살자: '30007',
  침식체: '30009',
  엽석연: '30042',
  '연옥을 누비는 자': '30052',
};

export function findBossDef(index: DatasetIndex, bossName: string): { def: number; enemyId: string; enemyName: string } | null {
  const gameId = BOSS_ENEMY_ALIASES[bossName];
  if (!gameId) return null;
  const record = index.enemies.get(`zzz:enemy:${gameId}`);
  if (!record) return null;
  const scaled = enemyFromRecord(record, 70);
  return { def: scaled.def, enemyId: record.id, enemyName: record.name };
}

function manualEffect(id: string, target: 'dmgBonus' | 'resPen' | 'defIgnore' | 'stunDmgBonus', magnitude: number): ActiveEffect {
  const definition: EffectDefinition = {
    effect_id: `manual.assault.${id}`,
    display_name: `Manual ${id}`,
    source_type: 'manual',
    source_id: 'assault-manual',
    effect_type: 'buff',
    target_stat: target,
    magnitude,
    operation: 'flat',
    target: 'self',
    trigger: 'always',
    condition: null,
    duration_sec: null,
    max_stacks: 1,
    stack_rule: 'none',
    refresh_rule: 'none',
    priority: 1,
    source_reference: 'manual assault input',
    verification_status: 'estimated',
  };
  return { definition, stacks: 1, appliedAt: 0, expiresAt: null, targetIndexes: [0] };
}

function manualEnemy(name: string, hp: number, def: number, element: ElementKey, resistance: number): EnemyState {
  return {
    id: 'assault:manual',
    name,
    level: 70,
    hp,
    maxHp: hp,
    def,
    resistance: { [element]: resistance },
    daze: 0,
    maxDaze: 1000,
    stunnedUntil: 0,
    anomalyBuildup: {},
    anomalyThreshold: 1000,
    anomalyCount: 0,
  };
}

export function runAssaultEstimate(index: DatasetIndex, preset: PartyPreset, options: AssaultOptions): AssaultOutput {
  if (!Number.isInteger(options.season) || options.season < 1) throw new Error('Season must be a positive integer');
  if (!Number.isInteger(options.bossIndex) || options.bossIndex < 0) throw new Error('Boss index must be a non-negative integer');
  if (!Number.isInteger(options.characterIndex) || options.characterIndex < 0 || options.characterIndex > 2) {
    throw new Error('Character index must be 0, 1 or 2');
  }
  if (!Number.isFinite(options.skillCoefficient) || options.skillCoefficient <= 0) {
    throw new Error('Skill coefficient must be positive');
  }
  if (!Number.isFinite(options.rotationTime) || options.rotationTime <= 0) {
    throw new Error('Rotation time must be positive');
  }
  const timeLimit = options.timeLimit ?? 180;
  if (!Number.isFinite(timeLimit) || timeLimit <= 0) throw new Error('Time limit must be positive');
  const stunUptime = Math.min(Math.max(options.stunUptime ?? 0, 0), 1);
  const anomalyCoefficient = options.anomalyCoefficient ?? 0;
  if (!Number.isFinite(anomalyCoefficient) || anomalyCoefficient < 0) throw new Error('Anomaly coefficient must be non-negative');
  const boss = findAssaultBoss(index.assault, options.season, options.bossIndex);
  const bossDefHint = findBossDef(index, boss.name);
  const enemyDef = options.enemyDef ?? bossDefHint?.def ?? DEFAULT_ENEMY_DEF;
  const enemyDefSource: 'user' | 'enemy_record' | 'default' =
    options.enemyDef !== undefined ? 'user' : bossDefHint ? 'enemy_record' : 'default';
  if (!Number.isFinite(enemyDef) || enemyDef < 0) throw new Error('Enemy DEF must be non-negative');
  const resistance = options.resistance ?? 0;
  if (!Number.isFinite(resistance)) throw new Error('Resistance must be a number');
  const mechanicScore = options.mechanicScore ?? 0;
  if (!Number.isFinite(mechanicScore) || mechanicScore < 0) throw new Error('Mechanic score must be non-negative');
  const mode = options.mode ?? 'trial';
  if (mode !== 'trial' && mode !== 'adversity') throw new Error('Mode must be trial or adversity');
  const thresholds = mode === 'adversity' ? index.assault.score.adversity_thresholds : index.assault.score.thresholds;

  let characterInfo: AssaultOutput['character'];
  let townStats: StatBlock;
  let activeEffects: ActiveEffect[];
  let enemy: EnemyState;
  let config = DEFAULT_COMBAT_CONFIG;
  let level: number;
  let element: ElementKey;

  if (options.manualStats) {
    const manual = options.manualStats;
    for (const [key, value] of Object.entries(manual)) {
      if (key === 'element') continue;
      if (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) {
        throw new Error(`Manual stat ${key} must be a non-negative number`);
      }
    }
    if (!(manual.atk > 0)) throw new Error('Manual ATK must be positive');
    element = manual.element ?? 'physical';
    level = manual.level ?? 60;
    if (!Number.isInteger(level) || level < 1 || level > 60) throw new Error('Manual level must be 1-60');
    townStats = {
      ...emptyStats(),
      atk: manual.atk,
      critRate: manual.critRate,
      critDmg: manual.critDmg,
      penRatio: manual.penRatio,
      penFlat: manual.penFlat,
      anomalyMastery: manual.anomalyMastery,
    };
    activeEffects = [];
    if (manual.dmgBonus > 0) activeEffects.push(manualEffect('dmgBonus', 'dmgBonus', manual.dmgBonus));
    if (manual.resPen > 0) activeEffects.push(manualEffect('resPen', 'resPen', manual.resPen));
    if (manual.defReduction > 0) activeEffects.push(manualEffect('defReduction', 'defIgnore', manual.defReduction));
    if (manual.stunDmgBonus > 0) activeEffects.push(manualEffect('stunDmgBonus', 'stunDmgBonus', manual.stunDmgBonus));
    enemy = manualEnemy(boss.name, boss.hp, enemyDef, element, resistance);
    characterInfo = {
      index: 0,
      id: 'manual',
      name: 'Manual stats',
      element,
      level,
      atk: manual.atk,
      critRate: manual.critRate,
      critDmg: manual.critDmg,
      penRatio: manual.penRatio,
      penFlat: manual.penFlat,
      anomalyMastery: manual.anomalyMastery,
    };
  } else {
    const party = resolvePartySnapshot(index, preset);
    const character = party.characters[options.characterIndex]!;
    const state = createBattleState(
      party,
      {
        id: `assault:${options.season}:${options.bossIndex}`,
        name: boss.name,
        level: 70,
        hp: boss.hp,
        def: enemyDef,
        resistance: { [character.element]: resistance },
        maxDaze: 1000,
      },
      { timeLimit },
    );
    state.activeIndex = options.characterIndex;
    const combatant = state.combatants[options.characterIndex]!;
    townStats = combatant.townStats;
    activeEffects = [...combatant.activeEffects, ...activeAbilityEffectsForCharacter(index, preset, options.characterIndex, { tags: new Set(['stunned', 'chain', 'ultimate', 'ex', 'basic', 'dodge', 'swap']) })];
    enemy = state.enemy;
    config = state.config;
    level = character.level;
    element = character.element;
    characterInfo = {
      index: options.characterIndex,
      id: character.characterId,
      name: character.characterName,
      element,
      level,
      atk: combatant.townStats.atk,
      critRate: combatant.townStats.critRate,
      critDmg: combatant.townStats.critDmg,
      penRatio: combatant.townStats.penRatio,
      penFlat: combatant.townStats.penFlat,
      anomalyMastery: combatant.townStats.anomalyMastery,
    };
  }

  const action: ActionDefinition = {
    id: 'assault-rotation',
    name: 'Assault rotation',
    slot: 'special',
    type: 'exSpecial',
    element,
    durationSec: options.rotationTime,
    cooldownSec: 0,
    energyCost: 0,
    energyGain: 0,
    atkMultiplier: options.skillCoefficient / 100,
    hits: 1,
    daze: 0,
    anomalyBuildup: anomalyCoefficient > 0 ? config.anomalyThreshold : 0,
    anomalyMultiplier: anomalyCoefficient > 0 ? anomalyCoefficient / 100 : undefined,
    notes: 'User-provided rotation estimate',
  };

  const hit = calculateDamage({
    attackerIndex: 0,
    attackerElement: element,
    level,
    townStats,
    activeEffects,
    enemy,
    action,
    time: 0,
    config,
    stunUptime,
  });

  const perRotation = hit.breakdown.total + hit.anomalyDamage;
  const rotations = timeLimit / options.rotationTime;
  const total = perRotation * rotations;
  const dps = total / timeLimit;
  const damageScore = scoreAssaultDamage(total, boss.hp, index.assault, thresholds);
  const totalScore = Math.min(index.assault.score.max_damage_score, damageScore.score + Math.round(mechanicScore));

  const assumptions = [
    'Damage uses the public assault calculator formula: ATK × coefficient × DEF coefficient × DMG bonus × CRIT × resistance × stun.',
    options.skillMove
      ? `Skill coefficient comes from ${options.skillMove.name} Lv.${options.skillMove.level} × ${options.skillMove.uses} (Nanoka skill table). Rotation time is a user input.`
      : 'Skill coefficient and rotation time are user inputs, not character skill data.',
    enemyDefSource === 'user'
      ? 'Enemy DEF is a user input.'
      : enemyDefSource === 'enemy_record'
        ? `Boss DEF ${enemyDef} comes from the Nanoka enemy record ${bossDefHint?.enemyName} at Lv.70; override it if the assault variant differs.`
        : `Enemy DEF defaults to ${DEFAULT_ENEMY_DEF} from the sheet example; override it when the boss DEF is known.`,
    'Stun uptime is a blended multiplier, not a full stun timeline.',
    'Damage score uses the 29-bar table. Mechanic score is a separate user input.',
    'Anomaly damage uses the sheet formula; anomaly DMG bonus is not in the dataset.',
  ];
  if (options.manualStats) assumptions.push('Manual stats mode: the party preset and engine passives are not used.');

  return {
    season: options.season,
    boss: { name: boss.name, hp: boss.hp, def: enemyDef, defSource: enemyDefSource },
    character: characterInfo,
    input: {
      skillCoefficient: options.skillCoefficient,
      skillMove: options.skillMove ?? null,
      rotationTime: options.rotationTime,
      timeLimit,
      stunUptime,
      anomalyCoefficient,
      enemyDef,
      enemyDefSource,
      resistance,
      mechanicScore,
      manual: Boolean(options.manualStats),
      mode,
    },
    damage: {
      perRotation,
      total,
      dps,
      rotations,
      clearTimeSec: dps > 0 ? boss.hp / dps : null,
      breakdown: {
        atk: hit.breakdown.atk,
        multiplier: hit.breakdown.multiplier,
        base: hit.breakdown.base,
        dmgBonus: hit.breakdown.dmgBonus,
        critMultiplier: hit.breakdown.critMultiplier,
        defMultiplier: hit.breakdown.defMultiplier,
        resMultiplier: hit.breakdown.resMultiplier,
        stunMultiplier: hit.breakdown.stunMultiplier,
        anomalyDamage: hit.anomalyDamage,
      },
    },
    score: {
      damageScore: damageScore.score,
      mechanicScore: Math.round(mechanicScore),
      totalScore,
      maxDamageScore: damageScore.maxScore,
      rank: rankForScore(totalScore, damageScore.thresholds),
      barsCleared: damageScore.barsCleared,
      partialBar: damageScore.partialBar,
      damageFraction: damageScore.damageFraction,
      thresholds: damageScore.thresholds,
    },
    assumptions,
  };
}
