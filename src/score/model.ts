import type { BattleResult } from '../combat/types.ts';

/**
 * Score model.
 *
 * The 1-65,000 range in the project brief is NOT confirmed by any source
 * collected in this build. ZZZ scores differ per content (Shiyu Defense ranks
 * by clear time; Deadly Assault counts damage with content multipliers).
 * Therefore the model is rule-driven data, and each rule carries an explicit
 * `verified` flag. No rule in this file is verified.
 */
export type ScoreKind = 'damage' | 'time';

export interface ScoreRule {
  id: string;
  name: string;
  kind: ScoreKind;
  maxScore: number;
  /** Damage to score points conversion (damage kind). */
  damagePerPoint: number;
  /** Flat score for clearing before the limit (time kind). */
  clearScore: number;
  /** Score per second of time remaining (time kind). */
  timeBonusPerSecond: number;
  verified: boolean;
  source: string;
  notes: string;
}

export interface ScoreResult {
  ruleId: string;
  score: number;
  maxScore: number;
  breakdown: Array<{ label: string; value: number }>;
  verified: boolean;
  notes: string;
}

export function scoreBattle(result: BattleResult, rule: ScoreRule): ScoreResult {
  const breakdown: Array<{ label: string; value: number }> = [];
  let score = 0;

  if (rule.kind === 'damage') {
    const damageScore = result.totalDamage / rule.damagePerPoint;
    breakdown.push({ label: 'damage', value: Math.round(damageScore) });
    score += damageScore;
    if (result.status === 'won') {
      breakdown.push({ label: 'clear', value: Math.round(rule.clearScore) });
      score += rule.clearScore;
    }
  } else {
    if (result.status === 'won') {
      breakdown.push({ label: 'clear', value: rule.clearScore });
      score += rule.clearScore;
      const remaining = Math.max(0, result.timeLimit - result.time);
      const bonus = remaining * rule.timeBonusPerSecond;
      breakdown.push({ label: 'time_remaining_bonus', value: Math.round(bonus) });
      score += bonus;
    } else {
      breakdown.push({ label: 'clear', value: 0 });
    }
    breakdown.push({ label: 'time_used', value: Math.round(result.time) });
  }

  return {
    ruleId: rule.id,
    score: Math.max(0, Math.min(rule.maxScore, Math.round(score))),
    maxScore: rule.maxScore,
    breakdown,
    verified: rule.verified,
    notes: rule.notes,
  };
}

/** Placeholder rule to exercise the pipeline. NOT an official score formula. */
export const DAMAGE_SCORE_RULE: ScoreRule = {
  id: 'model.damage.v0',
  name: 'Damage-based placeholder',
  kind: 'damage',
  maxScore: 65000,
  damagePerPoint: 1000,
  clearScore: 0,
  timeBonusPerSecond: 0,
  verified: false,
  source: 'none (placeholder)',
  notes: 'The 65,000 cap comes from the project brief and is unverified for any live content.',
};

/** Placeholder rule for time-based content. NOT an official formula. */
export const TIME_SCORE_RULE: ScoreRule = {
  id: 'model.time.v0',
  name: 'Time-based placeholder',
  kind: 'time',
  maxScore: 20000,
  damagePerPoint: 0,
  clearScore: 15000,
  timeBonusPerSecond: 100,
  verified: false,
  source: 'none (placeholder)',
  notes: 'Shiyu Defense is time-ranked, but the point curve is not public.',
};
