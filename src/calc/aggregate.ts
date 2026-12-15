import { STAT_KEYS, STAT_FAMILY, emptyStats, roundStats, type StatBlock, type StatKey } from '../core/stats.ts';
import type { StatContribution, StatModifier } from './modifiers.ts';

/**
 * Stat aggregation.
 *
 * Verified ordering (Enka docs + community stat pages):
 *   Final = Base * (1 + unconditional percent) + unconditional flat
 *   Conditional in-combat bonuses then apply on top of the frozen town value.
 *
 * For hp / atk / def the base includes the character's base value, its
 * ascension and core bonuses, plus the W-Engine base ATK for ATK.
 * Percentage-type stats (CRIT Rate, CRIT DMG, PEN Ratio) only add.
 */
export interface AggregateResult {
  stats: StatBlock;
  contributions: StatContribution[];
}

const PERCENT_BASE_STATS: ReadonlySet<StatKey> = new Set([
  'hp',
  'atk',
  'def',
  'impact',
  'anomalyMastery',
  'anomalyProficiency',
  'energyRegen',
]);

const PERCENT_TYPE_STATS: ReadonlySet<StatKey> = new Set(['critRate', 'critDmg', 'penRatio']);

export function aggregateStats(base: StatBlock, modifiers: StatModifier[]): AggregateResult {
  const percentBucket = emptyStats();
  const flatBucket = emptyStats();
  const contributions: StatContribution[] = [];

  for (const m of modifiers) {
    const isPercentType = PERCENT_TYPE_STATS.has(m.stat);
    const appliesPercentMultiplier = !isPercentType && PERCENT_BASE_STATS.has(m.stat);

    if (isPercentType) {
      const amount = m.value;
      percentBucket[m.stat] += amount;
      contributions.push({ ...m, applied: amount });
      continue;
    }

    if (m.operation === 'percent' && appliesPercentMultiplier) {
      const amount = base[m.stat] * m.value;
      percentBucket[m.stat] += amount;
      contributions.push({ ...m, applied: amount });
      continue;
    }

    flatBucket[m.stat] += m.value;
    contributions.push({ ...m, applied: m.value });
  }

  const stats = emptyStats();
  for (const key of STAT_KEYS) {
    stats[key] = base[key] + percentBucket[key] + flatBucket[key];
  }

  // Clamp percentages that cannot exceed 1.0 in game terms.
  if (STAT_FAMILY.critRate === 'percent') stats.critRate = Math.min(stats.critRate, 1);
  return { stats: roundStats(stats), contributions };
}

/** Immutable "town" snapshot used as the base for combat modifiers. */
export function townSnapshot(stats: StatBlock): StatBlock {
  return { ...stats };
}
