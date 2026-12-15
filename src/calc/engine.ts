import type { StatKey, StatBlock } from '../core/stats.ts';
import { emptyStats } from '../core/stats.ts';
import type { EngineRecord, EngineScalingTable } from '../domain/types.ts';

/**
 * W-Engine stat contribution.
 *
 * Verified formula (Enka.Network API docs + ZenlessData templates):
 *   main = MainStat * (1 + LevelMult[rarity][level]/10000 + StarMain[rarity][break]/10000)
 *   secondary = SecondaryStat * (1 + StarSecondary[rarity][break]/10000)
 *
 * Example from the docs: 46 * (1 + 94090/10000 + 44610/10000) = 684 (Steel Cushion, Lv.60, break 5).
 * The secondary example: 960 * (1 + 15000/10000) = 2400 (24%).
 */
export interface EngineStats {
  baseAtk: number;
  secondary: Partial<StatBlock>;
  breakthrough: number;
  approximate: boolean;
}

const MAX_ENGINE_LEVEL = 60;

export function defaultBreakthrough(level: number): number {
  return Math.min(5, Math.max(0, Math.floor(level / 10)));
}

export function computeEngineStats(
  engine: EngineRecord,
  level: number,
  breakthrough?: number,
  scaling?: EngineScalingTable,
): EngineStats {
  const clamped = Math.min(Math.max(level, 1), MAX_ENGINE_LEVEL);
  const brk = breakthrough ?? defaultBreakthrough(clamped);
  if (brk < 0 || brk > 5) throw new Error(`Engine breakthrough out of range (0-5): ${brk}`);

  const levelMult = scaling?.levels[String(engine.rarity)]?.[clamped] ?? 0;
  const star = scaling?.stars[String(engine.rarity)]?.[String(brk)];
  const starMain = star?.main ?? 0;
  const starSecondary = star?.secondary ?? 0;

  const baseAtk = engine.mainStatBase * (1 + levelMult / 10000 + starMain / 10000);

  const secondary: Partial<StatBlock> = {};
  if (engine.secondaryStat) {
    const key = engine.secondaryStat as StatKey;
    secondary[key] = engine.secondaryRaw * (1 + starSecondary / 10000);
  }

  return {
    baseAtk: Math.floor(baseAtk),
    secondary,
    breakthrough: brk,
    approximate: !scaling || !star,
  };
}

export function applyEngineSecondary(target: StatBlock, engine: EngineStats): void {
  for (const [key, value] of Object.entries(engine.secondary) as Array<[StatKey, number]>) {
    target[key] += value;
  }
}

export function emptyEngineStats(): StatBlock {
  return emptyStats();
}
