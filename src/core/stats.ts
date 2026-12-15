/**
 * Canonical stat vocabulary and raw game property mapping.
 *
 * Unit rules:
 *  - flat stats (hp, atk, def, impact, penFlat, anomaly mastery/proficiency) use integers
 *  - percentage stats (critRate, critDmg, penRatio, dmgBonus, ...) are stored as
 *    decimal fractions (0.05 = 5%)
 *  - energyRegen is stored as the in-game number (1.2), raw game value / 100
 *
 * Every conversion from a raw game property value goes through `fromRawProp`
 * so that unit mistakes stay in one place.
 */

export const STAT_KEYS = [
  'hp',
  'atk',
  'def',
  'impact',
  'critRate',
  'critDmg',
  'anomalyMastery',
  'anomalyProficiency',
  'penRatio',
  'penFlat',
  'energyRegen',
] as const;

export type StatKey = (typeof STAT_KEYS)[number];

export type StatBlock = Record<StatKey, number>;

export const ZERO_STATS: StatBlock = {
  hp: 0,
  atk: 0,
  def: 0,
  impact: 0,
  critRate: 0,
  critDmg: 0,
  anomalyMastery: 0,
  anomalyProficiency: 0,
  penRatio: 0,
  penFlat: 0,
  energyRegen: 0,
};

/** Game property ids used by Enka / the game client. */
export const PROP_IDS: Record<StatKey, number> = {
  hp: 11101,
  atk: 12101,
  def: 13101,
  impact: 12201,
  critRate: 20101,
  critDmg: 21101,
  penRatio: 23101,
  penFlat: 23201,
  energyRegen: 30501,
  // Verified against Nanoka's explicit property labels: 31201 is Anomaly Proficiency
  // and 31401 is Anomaly Mastery (they are swapped on several community sites).
  anomalyProficiency: 31201,
  anomalyMastery: 31401,
};

export type StatFamily = 'flat' | 'percent' | 'regen';

export const STAT_FAMILY: Record<StatKey, StatFamily> = {
  hp: 'flat',
  atk: 'flat',
  def: 'flat',
  impact: 'flat',
  critRate: 'percent',
  critDmg: 'percent',
  anomalyMastery: 'flat',
  anomalyProficiency: 'flat',
  penRatio: 'percent',
  penFlat: 'flat',
  energyRegen: 'regen',
};

const RAW_DIVISOR: Record<StatKey, number> = {
  hp: 1,
  atk: 1,
  def: 1,
  impact: 1,
  critRate: 10000,
  critDmg: 10000,
  anomalyMastery: 1,
  anomalyProficiency: 1,
  penRatio: 10000,
  penFlat: 1,
  energyRegen: 100,
};

/** Convert a raw game property value to the canonical unit. */
export function fromRawProp(stat: StatKey, raw: number): number {
  const d = RAW_DIVISOR[stat];
  return d === 1 ? raw : raw / d;
}

/** Convert a canonical value back to the raw game unit (inverse of fromRawProp). */
export function toRawProp(stat: StatKey, value: number): number {
  const d = RAW_DIVISOR[stat];
  return d === 1 ? value : Math.round(value * d);
}

export function statFromPropId(propId: number): StatKey | undefined {
  for (const key of STAT_KEYS) {
    if (PROP_IDS[key] === propId) return key;
  }
  return undefined;
}

export function isFlat(stat: StatKey): boolean {
  return STAT_FAMILY[stat] === 'flat';
}

export function emptyStats(): StatBlock {
  return { ...ZERO_STATS };
}

export function addStats(target: StatBlock, add: Partial<StatBlock>): StatBlock {
  for (const key of STAT_KEYS) {
    const v = add[key];
    if (v !== undefined) target[key] += v;
  }
  return target;
}

export function roundStats(stats: StatBlock): StatBlock {
  const out = emptyStats();
  for (const key of STAT_KEYS) {
    const v = stats[key];
    out[key] = STAT_FAMILY[key] === 'percent' ? Math.round(v * 10000) / 10000 : Math.round(v * 1000) / 1000;
  }
  return out;
}

/** Map an Enka property id map (raw values) to canonical stats. */
export function propsToStats(props: Record<string, number>): Partial<StatBlock> {
  const out: Partial<StatBlock> = {};
  for (const [rawId, rawValue] of Object.entries(props)) {
    const key = statFromPropId(Number(rawId));
    if (!key) continue;
    out[key] = fromRawProp(key, rawValue);
  }
  return out;
}

export type ElementKey =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'electric'
  | 'ether'
  | 'wind'
  | 'lumina'
  | 'unknown';

const ELEMENT_ALIASES: Record<string, ElementKey> = {
  physical: 'physical',
  physics: 'physical',
  phys: 'physical',
  fire: 'fire',
  ice: 'ice',
  elec: 'electric',
  electric: 'electric',
  electricy: 'electric',
  ether: 'ether',
  wind: 'wind',
  lumina: 'lumina',
  lumiflux: 'lumina',
};

export function normalizeElement(value: string | undefined): ElementKey {
  if (!value) return 'unknown';
  return ELEMENT_ALIASES[value.trim().toLowerCase()] ?? 'unknown';
}

export type ProfessionKey = 'attack' | 'stun' | 'anomaly' | 'support' | 'defense' | 'rupture' | 'armorer' | 'unknown';

const PROFESSION_ALIASES: Record<string, ProfessionKey> = {
  attack: 'attack',
  stun: 'stun',
  anomaly: 'anomaly',
  support: 'support',
  defense: 'defense',
  defender: 'defense',
  rupture: 'rupture',
  armorer: 'armorer',
};

export function normalizeProfession(value: string | undefined): ProfessionKey {
  if (!value) return 'unknown';
  return PROFESSION_ALIASES[value.trim().toLowerCase()] ?? 'unknown';
}
