/**
 * Collect the public Deadly Assault (강습전) calculator data.
 *
 * Sources:
 *  - Damage/Assault calculator sheet (season HP, damage formula examples)
 *  - Deadly Assault HP/score table (29 bars, points, HP multipliers)
 *  - Anomaly coefficient sheet (attribute/disorder coefficients)
 *
 * The sheet values are copied as data, not guessed. The generated file is
 * committed so the simulator runs offline. Re-run with:
 *   node scripts/collect-assault.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CALC_SHEET = 'https://docs.google.com/spreadsheets/d/135f_Nq_LW8QUEg1e6pE1JFWPEICoqaf0GOgZPBuanKw';
const HP_SHEET = 'https://docs.google.com/spreadsheets/d/1bM0GEhqGjKvi1ut8233V7CcH68wr01FRT__cat_W0YQ';
const OUT = join(process.cwd(), 'data', 'normalized', 'assault.json');

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function number(value: string | undefined): number | null {
  if (!value) return null;
  const cleaned = value.replace(/,/g, '').replace(/%/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

async function csv(url: string): Promise<string[][]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return parseCsv(await response.text());
}

function parseSeasons(rows: string[][]): Array<{ season: number; bosses: Array<{ name: string; hp: number }> }> {
  const seasons = new Map<number, Array<{ name: string; hp: number }>>();
  let current: Array<number | null> = [];
  for (const row of rows) {
    const header = row.map((cell) => cell.trim().match(/^시즌\s*(\d+)$/));
    if (header.some(Boolean)) {
      current = header.map((match) => (match ? Number(match[1]) : null));
      for (const season of current) {
        if (season !== null && !seasons.has(season)) seasons.set(season, []);
      }
      continue;
    }
    for (let col = 0; col < row.length; col += 2) {
      const label = (row[col] ?? '').trim();
      const hp = number(row[col + 1]);
      if (!label || hp === null) continue;
      const season = current[col];
      if (season === undefined || season === null) continue;
      seasons.get(season)!.push({ name: label, hp });
    }
  }
  return [...seasons.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, bosses]) => ({ season, bosses }));
}

function parseBars(rows: string[][]): Array<{ hp_multiplier: number; points: number }> {
  const pointsRow = rows.find((row) => row.some((cell) => cell.includes('Points >')));
  const hpRow = rows.find((row) => row.some((cell) => cell.includes('HP Mult >')));
  if (!pointsRow || !hpRow) throw new Error('Score table rows not found');

  const points = pointsRow
    .map((cell) => number(cell))
    .filter((value): value is number => value !== null && value >= 1000 && value <= 2700);
  const hpStart = hpRow.findIndex((cell) => cell.trim() === 'Total Hp');
  if (hpStart < 0) throw new Error('HP multiplier row has no Total Hp column');
  const hpMultipliers = hpRow
    .slice(hpStart + 1)
    .map((cell) => number(cell))
    .filter((value): value is number => value !== null && value >= 1000 && value <= 6000);

  if (points.length !== 29) throw new Error(`Expected 29 score bars, got ${points.length}`);
  if (hpMultipliers.length !== 29) throw new Error(`Expected 29 HP multipliers, got ${hpMultipliers.length}`);
  return points.map((value, index) => ({ hp_multiplier: hpMultipliers[index]!, points: value }));
}

function parseAnomaly(rows: string[][]): {
  elements: Array<{ name: string; attribute_per_tick: number; disorder_base: number | null; disorder_time: number | null }>;
} {
  const attribute = new Map<string, number>();
  const disorder = new Map<string, { base: number; time: number }>();
  for (const row of rows) {
    const name = (row[0] ?? '').trim();
    if (!name) continue;
    if (['연소', '침식', '감전', '쇄빙', '강타', '풍화'].includes(name)) {
      const value = number(row[1]);
      if (value !== null && !attribute.has(name)) attribute.set(name, value);
    }
    if (['연소', '침식', '감전', '쇄빙', '서리', '강타', '풍화'].includes(name)) {
      const base = number(row[1]);
      const time = number(row[2]);
      if (base !== null && time !== null && !disorder.has(name)) disorder.set(name, { base, time });
    }
  }
  const names = ['연소', '침식', '감전', '쇄빙', '강타', '풍화', '서리'];
  return {
    elements: names.map((name) => ({
      name,
      attribute_per_tick: attribute.get(name) ?? 0,
      disorder_base: disorder.get(name)?.base ?? null,
      disorder_time: disorder.get(name)?.time ?? null,
    })),
  };
}

async function main(): Promise<void> {
  const [hpRows, barRows, anomalyRows] = await Promise.all([
    csv(`${CALC_SHEET}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('시즌별강습HP')}`),
    csv(`${HP_SHEET}/export?format=csv&gid=0`),
    csv(`${CALC_SHEET}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('이상계수 도출용 시트')}`),
  ]);

  const allSeasons = parseSeasons(hpRows);
  const seasons = allSeasons.filter((season) => season.bosses.length > 0);
  const emptySeasons = allSeasons.filter((season) => season.bosses.length === 0).map((season) => season.season);
  const bars = parseBars(barRows);
  const anomaly = parseAnomaly(anomalyRows);
  if (seasons.length < 30) throw new Error(`Expected at least 30 seasons with bosses, got ${seasons.length}`);

  let cumulativePoints = 0;
  let cumulativeHp = 0;
  const totalHpMultiplier = bars.reduce((sum, bar) => sum + bar.hp_multiplier, 0);
  const scoreBars = bars.map((bar) => {
    cumulativePoints += bar.points;
    cumulativeHp += bar.hp_multiplier;
    return {
      ...bar,
      cumulative_points: cumulativePoints,
      cumulative_hp_fraction: cumulativeHp / totalHpMultiplier,
    };
  });

  const payload = {
    dataset_version: '0.1.0',
    collected_at: new Date().toISOString(),
    sources: {
      calculator: {
        url: `${CALC_SHEET}/htmlview`,
        notes: 'Damage formula, season HP, anomaly coefficients. Public community calculator.',
      },
      score_table: {
        url: `${HP_SHEET}/edit`,
        notes: '29 HP bars, points per bar, HP multipliers. Community datamine table.',
      },
      score_thresholds: {
        url: 'https://www.thegamer.com/zenless-zone-zero-zzz-complete-deadly-assault-guide',
        notes: 'Trial mode thresholds: B 6,000 / A 14,000 / S 20,000. Damage score cap 60,000.',
      },
    },
    score: {
      max_damage_score: 60000,
      total_hp_multiplier: totalHpMultiplier,
      bars: scoreBars,
      thresholds: { b: 6000, a: 14000, s: 20000 },
      adversity_thresholds: { b: 10000, a: 20000, s: 30000 },
    },
    seasons,
    empty_seasons: emptySeasons,
    anomaly,
    formula: {
      def_constant: 794,
      anomaly_base_damage_bonus: 1.15,
      anomaly_level_curve: '1 + (level - 1) / 59',
      notes: 'DEF coefficient = 794 / (794 + max(0, DEF * (1 - PEN%) - PEN)).',
    },
  };

  mkdirSync(join(process.cwd(), 'data', 'normalized'), { recursive: true });
  writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(`wrote ${OUT}: ${seasons.length} seasons, ${scoreBars.length} score bars`);
}

await main();
