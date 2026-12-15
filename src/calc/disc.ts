import type { StatBlock, StatKey } from '../core/stats.ts';
import type { DiscSetRecord, PresetDisc } from '../domain/types.ts';
import type { StatModifier } from './modifiers.ts';

/**
 * Drive disc contribution.
 *
 * Disc main/sub stat values are explicit numbers in the preset. The project
 * does not ship a disc stat table yet: the game values depend on slot, rarity
 * and level and no source verified in this build publishes the full table.
 * Presets therefore record where each number came from (`statOrigin`).
 */
export interface DiscResolution {
  modifiers: StatModifier[];
  setPieces: Map<string, number>;
  warnings: string[];
  fourPieceText: string[];
}

const PERCENT_STATS: ReadonlySet<StatKey> = new Set(['critRate', 'critDmg', 'penRatio', 'hp', 'atk', 'def', 'impact', 'energyRegen']);

function isPercentValue(stat: StatKey, value: number): boolean {
  // Values from the game are either flat (hundreds/thousands) or fractions.
  // The preset contract is: percent stats use fractions, flat stats use integers.
  return PERCENT_STATS.has(stat) && value > 0 && value < 5;
}

export function collectDiscModifiers(
  discs: PresetDisc[],
  sets: Map<string, DiscSetRecord>,
): DiscResolution {
  const modifiers: StatModifier[] = [];
  const setPieces = new Map<string, number>();
  const warnings: string[] = [];
  const seenSlots = new Set<number>();

  for (const disc of discs) {
    if (seenSlots.has(disc.slot)) warnings.push(`Duplicate disc slot ${disc.slot}`);
    seenSlots.add(disc.slot);
    if (disc.slot < 1 || disc.slot > 6) warnings.push(`Invalid disc slot ${disc.slot}`);
    if (disc.setId) {
      setPieces.set(disc.setId, (setPieces.get(disc.setId) ?? 0) + 1);
      if (!sets.has(disc.setId)) warnings.push(`Unknown disc set ${disc.setId} on slot ${disc.slot}`);
    }
    if (disc.mainStat) {
      modifiers.push({
        stat: disc.mainStat.stat,
        operation: isPercentValue(disc.mainStat.stat, disc.mainStat.value) ? 'percent' : 'flat',
        value: disc.mainStat.value,
        source: { kind: 'disc', id: `${disc.slot}`, label: `Slot ${disc.slot} main` },
      });
    }
    for (const sub of disc.subStats) {
      modifiers.push({
        stat: sub.stat,
        operation: isPercentValue(sub.stat, sub.value) ? 'percent' : 'flat',
        value: sub.value,
        source: { kind: 'disc', id: `${disc.slot}`, label: `Slot ${disc.slot} sub` },
      });
    }
  }

  const fourPieceText: string[] = [];
  for (const [setId, pieces] of setPieces) {
    const set = sets.get(setId);
    if (!set) continue;
    if (pieces >= 2) {
      for (const [stat, value] of Object.entries(set.twoPieceStats) as Array<[StatKey, number]>) {
        if (value === 0 || Number.isNaN(value)) continue;
        const percentStat = stat === 'critRate' || stat === 'critDmg' || stat === 'penRatio';
        modifiers.push({
          stat,
          operation: percentStat ? 'flat' : 'percent',
          value,
          source: { kind: 'set', id: setId, label: `${set.names.en} (2-piece)` },
        });
      }
    }
    if (pieces >= 4 && set.fourPieceText) fourPieceText.push(set.fourPieceText);
  }

  return { modifiers, setPieces, warnings, fourPieceText };
}

export function discStatsPreview(modifiers: StatModifier[]): Partial<StatBlock> {
  const out: Partial<StatBlock> = {};
  for (const m of modifiers) {
    out[m.stat] = (out[m.stat] ?? 0) + (m.operation === 'percent' ? m.value : m.value);
  }
  return out;
}
