import type { AssaultData, AssaultScoreBar } from '../domain/assault.ts';

export type AssaultRank = 'S' | 'A' | 'B' | 'none';

export interface AssaultScoreResult {
  /** Damage score only, 0..60,000. */
  score: number;
  maxScore: number;
  barsCleared: number;
  /** 0..1 progress inside the next bar. */
  partialBar: number;
  /** 0..1 of the boss total HP covered by the damage. */
  damageFraction: number;
  rank: AssaultRank;
  thresholds: { b: number; a: number; s: number };
}

/**
 * Convert damage into the Deadly Assault damage score.
 *
 * The boss has 29 bars. Each bar has its own HP share and point value. Damage
 * fills bars in order; a partial bar gives a proportional part of its points.
 * This is the community-verified damage score only. Mechanic points are extra.
 */
export function scoreAssaultDamage(
  damage: number,
  bossHp: number,
  data: AssaultData,
  thresholds: { b: number; a: number; s: number } = data.score.thresholds,
): AssaultScoreResult {
  if (!Number.isFinite(damage) || damage < 0) throw new Error('Damage must be a non-negative number');
  if (!Number.isFinite(bossHp) || bossHp <= 0) throw new Error('Boss HP must be positive');

  const bars = data.score.bars;
  const totalMultiplier = data.score.total_hp_multiplier;
  let remaining = damage;
  let score = 0;
  let barsCleared = 0;
  let partialBar = 0;

  for (const bar of bars) {
    const barHp = (bossHp * bar.hp_multiplier) / totalMultiplier;
    if (remaining >= barHp) {
      score += bar.points;
      remaining -= barHp;
      barsCleared += 1;
      continue;
    }
    partialBar = barHp > 0 ? remaining / barHp : 0;
    score += bar.points * partialBar;
    break;
  }

  const rounded = Math.max(0, Math.min(data.score.max_damage_score, Math.round(score)));
  return {
    score: rounded,
    maxScore: data.score.max_damage_score,
    barsCleared,
    partialBar,
    damageFraction: Math.min(1, damage / bossHp),
    rank: rankForScore(rounded, thresholds),
    thresholds,
  };
}

export function rankForScore(score: number, thresholds: { b: number; a: number; s: number }): AssaultRank {
  if (score >= thresholds.s) return 'S';
  if (score >= thresholds.a) return 'A';
  if (score >= thresholds.b) return 'B';
  return 'none';
}

/** Find one season. Throws instead of guessing when the season is absent. */
export function findAssaultSeason(data: AssaultData, season: number) {
  const found = data.seasons.find((entry) => entry.season === season);
  if (!found) throw new Error(`Unknown Deadly Assault season: ${season}`);
  return found;
}

/** Find one boss inside a season. Index is 0-based. */
export function findAssaultBoss(data: AssaultData, season: number, bossIndex: number) {
  const entry = findAssaultSeason(data, season);
  const boss = entry.bosses[bossIndex];
  if (!boss) throw new Error(`Season ${season} has no boss at index ${bossIndex}`);
  return boss;
}

/** The bar table is useful for UI and tests. */
export function assaultBarHp(bossHp: number, bar: AssaultScoreBar, data: AssaultData): number {
  return (bossHp * bar.hp_multiplier) / data.score.total_hp_multiplier;
}
