import type { ElementKey, StatBlock } from '../core/stats.ts';
import { combatStats, gatherModifiers, type ActiveEffect } from '../effects/engine.ts';
import type { ActionDefinition, CombatConfig, DamageBreakdown, EnemyState } from './types.ts';

/**
 * Damage model v0.
 *
 * Verified parts:
 *  - ATK × skill multiplier is the base term (game skill descriptions).
 *  - CRIT Rate / CRIT DMG are additive stats and crits multiply damage by
 *    (1 + CRIT DMG).
 *
 * Model parts (NOT verified against the game client, see docs/COMBAT_RULES.md):
 *  - DEF mitigation uses a constant: DEF / (DEF + constant).
 *  - the 1.5x stunned damage bonus.
 *  - anomaly burst damage.
 */
export interface DamageInput {
  attackerIndex: number;
  /**
   * Element of the acting character. The game applies the character's element to every attack.
   * `unknown` stays unknown; only an omitted value falls back to the action element.
   */
  attackerElement?: ElementKey;
  level: number;
  townStats: StatBlock;
  activeEffects: ActiveEffect[];
  enemy: EnemyState;
  action: ActionDefinition;
  time: number;
  config: CombatConfig;
  rng?: () => number;
  /**
   * Optional stun uptime (0..1) for a rotation estimate. When set, it replaces
   * the timeline stun check with a blended multiplier.
   */
  stunUptime?: number;
  contextTags?: ReadonlySet<string>;
}

export interface DamageResult {
  breakdown: DamageBreakdown;
  anomalyTriggered: boolean;
  anomalyDamage: number;
  /** Gauge value for the attack's element after this hit. */
  newBuildup: number;
}

export function expectedCritMultiplier(critRate: number, critDmg: number): number {
  return 1 + Math.min(Math.max(critRate, 0), 1) * Math.max(critDmg, 0);
}

export function calculateDamage(input: DamageInput): DamageResult {
  const { action, enemy, config, time } = input;
  const stats = combatStats(input.townStats, input.activeEffects, input.attackerIndex, time, input.contextTags);
  const effects = gatherModifiers(input.activeEffects, input.attackerIndex, time, input.contextTags);
  const element: ElementKey = input.attackerElement ?? action.element;

  const base = stats.atk * action.atkMultiplier;
  const dmgBonus = effects.dmgBonus + (effects.elementDmgBonus[element] ?? 0);
  const dmgBonusMultiplier = 1 + dmgBonus;
  const critRoll = input.rng ? input.rng() : 0;
  const crit = config.deterministicCrit ? false : critRoll < stats.critRate;
  const critMultiplier = config.deterministicCrit
    ? expectedCritMultiplier(stats.critRate, stats.critDmg)
    : crit
      ? 1 + stats.critDmg
      : 1;

  const penRatio = Math.min(Math.max(stats.penRatio, 0), 1);
  const penFlat = Math.max(0, stats.penFlat);
  const effectiveDef = Math.max(
    0,
    enemy.def * (1 - Math.min(effects.defIgnore, 1)) * (1 - penRatio) - penFlat,
  );
  const defMultiplier = config.defConstant / (config.defConstant + effectiveDef);
  const enemyRes = enemy.resistance[element] ?? 0;
  // Negative resistance is a weakness and raises damage above 1.0.
  const resMultiplier = Math.max(0, 1 - (enemyRes - effects.resPen));
  const stunned = enemy.stunnedUntil > time;
  const stunUptime = input.stunUptime !== undefined ? Math.min(Math.max(input.stunUptime, 0), 1) : null;
  const stunBase =
    stunUptime !== null
      ? 1 + stunUptime * (config.stunDamageMultiplier - 1)
      : stunned
        ? config.stunDamageMultiplier
        : 1;
  const stunBonus = stunUptime !== null ? stunUptime * effects.stunDmgBonus : stunned ? effects.stunDmgBonus : 0;
  const stunMultiplier = stunBase + stunBonus;

  const total = base * dmgBonusMultiplier * critMultiplier * defMultiplier * resMultiplier * stunMultiplier;

  let newBuildup = enemy.anomalyBuildup[element] ?? 0;
  let anomalyTriggered = false;
  let anomalyDamage = 0;
  if (action.anomalyBuildup > 0) {
    newBuildup += action.anomalyBuildup;
    if (newBuildup >= config.anomalyThreshold) {
      anomalyTriggered = true;
      newBuildup = 0;
      if (action.anomalyMultiplier !== undefined) {
        // Public assault calculator formula:
        // ATK * coefficient * (mastery / 100) * levelCurve * anomaly DMG bonus
        // * DEF coefficient * resistance * stun * received damage.
        const levelCurve = 1 + (Math.max(1, input.level) - 1) / 59;
        const masteryMultiplier = Math.max(0, stats.anomalyMastery) / 100;
        const anomalyBonus = 1.15 + effects.anomalyDmgBonus;
        anomalyDamage =
          stats.atk *
          action.anomalyMultiplier *
          masteryMultiplier *
          levelCurve *
          anomalyBonus *
          defMultiplier *
          resMultiplier *
          stunMultiplier;
      } else {
        anomalyDamage = stats.atk * config.anomalyDamageMultiplier * resMultiplier;
      }
    }
  }

  return {
    breakdown: {
      element,
      atk: stats.atk,
      multiplier: action.atkMultiplier,
      base,
      dmgBonus,
      critMultiplier,
      defMultiplier,
      resMultiplier,
      stunMultiplier,
      penRatio,
      penFlat,
      total,
      crit,
    },
    anomalyTriggered,
    anomalyDamage,
    newBuildup,
  };
}

/** Fast estimate used by the AI policies. Does not mutate state. */
export function estimateDamage(input: DamageInput): number {
  return calculateDamage(input).breakdown.total;
}
