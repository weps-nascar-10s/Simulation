import { STAT_KEYS, propsToStats, statFromPropId, type StatBlock } from '../core/stats.ts';
import type { CharacterRecord } from '../domain/types.ts';

/**
 * Character base stats.
 *
 * Verified formula (Enka.Network API docs, "Agent Stats"):
 *   base = BaseProps[prop]
 *        + floor(GrowthProps[prop] * (level - 1) / 10000)
 *        + PromotionProps[ascension][prop]
 *        + CoreEnhancementProps[coreLevel][prop]
 *
 * Ascension is 0..5 in the Enka store (5 = final breakthrough). Core level is
 * 0..6 (F). Both are validated against Nanoka's breakthrough table in
 * tests/stat-verification.test.ts.
 */
export interface CharacterBaseInput {
  level: number;
  ascension: number;
  coreLevel: number;
}

export interface BaseStatContribution {
  source: 'base' | 'growth' | 'promotion' | 'core';
  stats: StatBlock;
}

export interface CharacterBaseResult {
  stats: StatBlock;
  contributions: BaseStatContribution[];
}

function statBlockFromRaw(map: Record<string, number>): StatBlock {
  const block = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as StatBlock;
  const partial = propsToStats(map);
  for (const key of STAT_KEYS) block[key] += partial[key] ?? 0;
  return block;
}

export function assertCharacterLevel(record: CharacterRecord, input: CharacterBaseInput): void {
  if (input.level < 1 || input.level > 60) throw new Error(`Level out of range (1-60): ${input.level}`);
  if (input.ascension < 0 || input.ascension > 5) throw new Error(`Ascension out of range (0-5): ${input.ascension}`);
  if (input.coreLevel < 0 || input.coreLevel > 6) throw new Error(`Core level out of range (0-6): ${input.coreLevel}`);
  const cap = [10, 20, 30, 40, 50, 60][input.ascension] ?? 60;
  if (input.level > cap) {
    throw new Error(`${record.names.en}: level ${input.level} exceeds the ascension ${input.ascension} cap of ${cap}`);
  }
  const maxLevel = record.levelBreakthrough.find((r) => r.phase === input.ascension + 1)?.levelMax;
  if (maxLevel && input.level > maxLevel) {
    throw new Error(`${record.names.en}: level ${input.level} exceeds the Nanoka breakthrough cap of ${maxLevel}`);
  }
}

export function computeCharacterBase(record: CharacterRecord, input: CharacterBaseInput): CharacterBaseResult {
  assertCharacterLevel(record, input);

  const base = statBlockFromRaw(record.baseProps);
  const growth = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as StatBlock;
  for (const [rawId, rawValue] of Object.entries(record.growthProps)) {
    const key = statFromPropId(Number(rawId));
    if (!key) continue;
    // Growth values are stored multiplied by 10,000 (Enka docs: GrowthProps * (level - 1) / 10000).
    growth[key] += Math.floor((rawValue * (input.level - 1)) / 10000);
  }
  const promotion = statBlockFromRaw(record.promotionProps[input.ascension] ?? {});
  const core = statBlockFromRaw(record.coreEnhancementProps[input.coreLevel] ?? {});

  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as StatBlock;
  for (const key of STAT_KEYS) {
    stats[key] = base[key] + growth[key] + promotion[key] + core[key];
  }

  return {
    stats,
    contributions: [
      { source: 'base', stats: base },
      { source: 'growth', stats: growth },
      { source: 'promotion', stats: promotion },
      { source: 'core', stats: core },
    ],
  };
}
