/**
 * Normalizer: raw Nanoka payloads + Enka store -> canonical dataset.
 *
 * Rules:
 *  - Enka supplies numeric props (base / growth / promotion / core enhancement).
 *  - Nanoka supplies display text (skills, passives, mindscapes, core levels).
 *  - Both are joined on the game id, never on a display name.
 *  - Conflicts are not silently overwritten; they are written to the
 *    validation report with both values.
 *
 * Usage: node scripts/build-dataset.ts
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { characterId, discSetId, enemyId, engineId } from '../src/core/ids.ts';
import { fromRawProp, normalizeElement, normalizeProfession, statFromPropId, type ElementKey, type StatKey } from '../src/core/stats.ts';
import { makeSource, type ValidationIssue } from '../src/core/source.ts';
import { stripMarkup, unique } from '../src/domain/text.ts';
import { parseEnginePassive } from '../src/data/enginePassive.ts';
import { evaluateSkillFormula } from '../src/calc/skills.ts';
import type {
  CharacterCoreLevel,
  CharacterMindscape,
  CharacterRecord,
  CharacterSkillHit,
  CharacterSkillMove,
  CharacterSkillText,
  DatasetManifest,
  DiscItemRecord,
  DiscSetRecord,
  EngineRecord,
  EngineScalingTable,
  EnemyCurve,
  EnemyRecord,
  SkillSlot,
} from '../src/domain/types.ts';

const ROOT = process.cwd();
const RAW_NANOKA = join(ROOT, 'data', 'raw', 'nanoka');
const RAW_ENKA = join(ROOT, 'data', 'raw', 'enka');
const RAW_ZD = join(ROOT, 'data', 'raw', 'zenlessdata');
const OUT = join(ROOT, 'data', 'normalized');

interface NanokaFile<T> {
  url: string;
  fetched_at: string;
  game_version: string;
  payloads: T[];
}

interface RosterEntry {
  code?: string;
  rank?: number;
  element?: number;
  camp?: number;
  en?: string;
  ko?: string;
  zh?: string;
  ja?: string;
}

interface NanokaDetail {
  id: number;
  name: string;
  icon: string;
  rarity: number;
  weapon_type: Record<string, string>;
  element_type: Record<string, string>;
  hit_type: Record<string, string>;
  camp: Record<string, string>;
  stats: Record<string, number>;
  level: Record<string, { hp_max: number; attack: number; defence: number; level_max: number; level_min: number }>;
  extra_level: Record<string, { max_level: number; extra: Record<string, { name: string; value: number }> }>;
  skill: Record<
    string,
    {
      description: Array<{
        name: string;
        desc: string;
        potential?: number[];
        param?: Array<{
          name: string;
          desc?: string;
          param?: Record<
            string,
            {
              main?: number;
              growth?: number;
              format?: string;
              damage_percentage?: number;
              damage_percentage_growth?: number;
              stun_ratio?: number;
              stun_ratio_growth?: number;
            }
          > | null;
        }>;
      }>;
      material?: Record<string, unknown>;
    }
  >;
  passive: {
    level: Record<string, { level: number; name: string[]; desc: string[] }>;
  };
  talent: Record<string, { level: number; name: string; desc: string }>;
  potential_detail: Record<string, { level: number; name: string; desc: string; level_show_name?: string }>;
}

interface NanokaWeapon {
  icon: string;
  rank: number;
  type: number;
  en: string;
  atk: number;
  desc: string;
  sub: string;
  ko?: string;
  zh?: string;
  ja?: string;
}

interface NanokaWeaponDetail {
  id: number;
  name: string;
  rarity: number;
  talents: Record<string, { name: string; desc: string }>;
}

interface SavedWeaponDetail {
  url: string;
  fetched_at: string;
  game_version: string;
  build: string;
  payload: NanokaWeaponDetail;
}

interface LoadedWeaponDetail {
  detail: NanokaWeaponDetail;
  url: string;
  fetched_at: string;
  game_version: string;
  build: string;
}

interface NanokaMonsterCard {
  rarity?: number;
  group?: number;
  en?: string;
  ko?: string;
  zh?: string;
  ja?: string;
  desc?: string;
}

interface NanokaMonsterInfo {
  id: number;
  code_name: string;
  tag?: string[];
  type?: string;
  element?: Record<string, number>;
  stats: Record<string, number>;
  curves?: Record<string, { curve?: number[]; ratio?: number }>;
}

interface NanokaMonsterDetail {
  id: number;
  monster_id: number;
  monster_info: Record<string, NanokaMonsterInfo>;
  name: string;
  rarity: number;
  group_desc?: string;
}

interface SavedMonsterDetail {
  url: string;
  fetched_at: string;
  game_version: string;
  build: string;
  payload: NanokaMonsterDetail;
}

interface NanokaSuit {
  icon: string;
  en: { name: string; desc2: string; desc4: string };
  ko?: { name?: string };
  zh?: { name?: string };
  ja?: { name?: string };
}

interface EnkaAvatar {
  Name: string;
  Rarity: number;
  ProfessionType: string;
  ElementTypes: string[];
  BaseProps: Record<string, number>;
  GrowthProps: Record<string, number>;
  PromotionProps: Array<Record<string, number>>;
  CoreEnhancementProps: Array<Record<string, number>>;
}

interface EnkaWeapon {
  Rarity: number;
  ProfessionType: string;
  MainStat: { PropertyId: number; PropertyValue: number };
  SecondaryStat: { PropertyId: number; PropertyValue: number };
}

interface EnkaEquipment {
  Items: Record<string, { Rarity: number; SuitId: number }>;
  Suits: Record<string, { SetBonusProps?: Record<string, number>; Name: string }>;
}

const SECONDARY_PROPS: Record<number, { stat: StatKey; percent: boolean }> = {
  11102: { stat: 'hp', percent: true },
  11103: { stat: 'hp', percent: false },
  12102: { stat: 'atk', percent: true },
  12103: { stat: 'atk', percent: false },
  13102: { stat: 'def', percent: true },
  13103: { stat: 'def', percent: false },
  20103: { stat: 'critRate', percent: true },
  21103: { stat: 'critDmg', percent: true },
  23103: { stat: 'penRatio', percent: true },
  23203: { stat: 'penFlat', percent: false },
  12202: { stat: 'impact', percent: true },
  31403: { stat: 'anomalyMastery', percent: false },
  31203: { stat: 'anomalyProficiency', percent: false },
};

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function nanokaDir(): string {
  const manifest = readJson<{ game_version: string | null }>(join(RAW_NANOKA, 'manifest.json'));
  const dir = join(RAW_NANOKA, manifest.game_version ?? 'unknown');
  if (!existsSync(dir)) throw new Error(`Nanoka snapshot directory not found: ${dir}`);
  return dir;
}

/** W-Engine detail pages are collected separately because the list only has flavor text. */
function loadWeaponDetails(issues: ValidationIssue[]): Map<number, LoadedWeaponDetail> {
  const out = new Map<number, LoadedWeaponDetail>();
  const root = join(RAW_NANOKA, 'weapon_details');
  const manifestFile = join(root, 'manifest.json');
  if (!existsSync(manifestFile)) {
    issues.push({ severity: 'warning', code: 'engine_passive_missing', message: 'W-Engine detail snapshot is missing; engine passives are not applied' });
    return out;
  }
  const manifest = readJson<{ snapshot_dir: string | null }>(manifestFile);
  if (!manifest.snapshot_dir) return out;
  const dir = join(root, manifest.snapshot_dir);
  if (!existsSync(dir)) {
    issues.push({ severity: 'warning', code: 'engine_passive_missing', message: `W-Engine detail directory is missing: ${dir}` });
    return out;
  }
  for (const file of readdirSync(dir).filter((f) => /^\d+\.json$/.test(f))) {
    const saved = readJson<SavedWeaponDetail>(join(dir, file));
    out.set(saved.payload.id, {
      detail: saved.payload,
      url: saved.url,
      fetched_at: saved.fetched_at,
      game_version: saved.game_version,
      build: saved.build,
    });
  }
  return out;
}

/** Parse damage multipliers from the Nanoka skill parameter table. */
function loadZsimMotion(): Array<{ gameId: number; damageRatio: number; ticks: number }> {
  const file = join(ROOT, 'data', 'normalized', 'zsim-skill-motion.json');
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Array<{
      gameId: number;
      damageRatio: number;
      ticks: number;
      swapCancelTicks?: number;
      energyCost?: number;
      energyGain?: number;
      energyThreshold?: number;
      decibelCost?: number;
      decibelGain?: number;
      decibelThreshold?: number;
      feverGain?: number;
      maxRepeatTimes?: number;
      doImmediately?: boolean;
    }>;
  } catch {
    return [];
  }
}

function buildSkillMoves(detail: NanokaDetail, gameId: number, motionRows: Array<{ gameId: number; damageRatio: number; ticks: number; swapCancelTicks?: number; energyCost?: number; energyGain?: number; energyThreshold?: number; decibelCost?: number; decibelGain?: number; decibelThreshold?: number; feverGain?: number; maxRepeatTimes?: number; doImmediately?: boolean }>): CharacterSkillMove[] {
  const moves: CharacterSkillMove[] = [];
  const motionByRatio = new Map(
    motionRows
      .filter((row) => row.gameId === gameId)
      .map((row) => [row.damageRatio.toFixed(6), row] as const),
  );
  for (const [slot, block] of Object.entries(detail.skill ?? {})) {
    for (const item of block.description ?? []) {
      // Potential variants are alternate versions of the same move. Keep the base entry.
      if (!item.param || (item.potential?.length ?? 0) > 0) continue;
      const hits: CharacterSkillHit[] = [];
      for (const param of item.param) {
        if (!/DMG/i.test(param.name) || /Daze/i.test(param.name)) continue;
        if (!param.param) continue;
        const baseRaw = evaluateSkillFormula(param.desc, param.param, 1);
        const level2Raw = evaluateSkillFormula(param.desc, param.param, 2);
        if (baseRaw === null || level2Raw === null || !(baseRaw > 0)) continue;
        const firstId = Object.keys(param.param)[0];
        const first = firstId ? param.param[firstId] : undefined;
        if (!firstId || !first) continue;
        const baseDaze = Number(first.stun_ratio ?? 0);
        const growthDaze = Number(first.stun_ratio_growth ?? 0);
        hits.push({
          id: firstId,
          name: stripMarkup(param.name),
          basePercent: baseRaw / 100,
          growthPercent: (level2Raw - baseRaw) / 100,
          baseDaze: baseDaze > 0 ? baseDaze / 100 : null,
          growthDaze: baseDaze > 0 ? growthDaze / 100 : null,
        });
      }
      if (hits.length === 0) continue;
      const basePercent = hits.reduce((sum, hit) => sum + hit.basePercent, 0);
      const growthPercent = hits.reduce((sum, hit) => sum + hit.growthPercent, 0);
      let durationTicks: number | null = 0;
      const motionRowsForMove: Array<(typeof motionRows)[number]> = [];
      for (const hit of hits) {
        const row = motionByRatio.get((hit.basePercent / 100).toFixed(6));
        if (row === undefined) {
          durationTicks = null;
          break;
        }
        durationTicks = (durationTicks ?? 0) + row.ticks;
        motionRowsForMove.push(row);
      }
      const firstMotion = motionRowsForMove[0];
      const slug = stripMarkup(item.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      moves.push({
        id: `zzz:skill:${gameId}:${hits[0]!.id}:${slug || moves.length}`,
        slot: slot as SkillSlot,
        name: stripMarkup(item.name),
        hits,
        basePercent,
        growthPercent,
        maxLevel: 16,
        durationTicks,
        durationSec: durationTicks === null ? null : durationTicks / 60,
        swapCancelTicks: firstMotion?.swapCancelTicks ?? 0,
        energyCost: firstMotion?.energyCost ?? 0,
        energyGain: firstMotion?.energyGain ?? 0,
        energyThreshold: firstMotion?.energyThreshold ?? 0,
        decibelCost: firstMotion?.decibelCost ?? 0,
        decibelGain: firstMotion?.decibelGain ?? 0,
        decibelThreshold: firstMotion?.decibelThreshold ?? 0,
        feverGain: firstMotion?.feverGain ?? 0,
        maxRepeatTimes: firstMotion?.maxRepeatTimes ?? 1,
        doImmediately: firstMotion?.doImmediately ?? false,
      });
    }
  }
  return moves;
}

function blankStats(): Record<StatKey, number> {
  return { hp: 0, atk: 0, def: 0, impact: 0, critRate: 0, critDmg: 0, anomalyMastery: 0, anomalyProficiency: 0, penRatio: 0, penFlat: 0, energyRegen: 0 };
}

function convertSetBonus(props: Record<string, number> | undefined): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  if (!props) return out;
  for (const [rawId, rawValue] of Object.entries(props)) {
    const id = Number(rawId);
    const direct = statFromPropId(id);
    if (direct) {
      out[direct] = (out[direct] ?? 0) + fromRawProp(direct, rawValue);
      continue;
    }
    const secondary = SECONDARY_PROPS[id];
    if (secondary) {
      const value = secondary.percent ? rawValue / 10000 : rawValue;
      out[secondary.stat] = (out[secondary.stat] ?? 0) + value;
    }
  }
  return out;
}

function convertSecondary(propId: number, raw: number): { stat: StatKey | null; value: number } {
  const direct = statFromPropId(propId);
  if (direct) return { stat: direct, value: fromRawProp(direct, raw) };
  const secondary = SECONDARY_PROPS[propId];
  if (secondary) return { stat: secondary.stat, value: secondary.percent ? raw / 10000 : raw };
  return { stat: null, value: raw };
}

interface LevelRow {
  DJKHHFLNAPM: number;
  DKAPIDHMENN: number;
  JEPKKFHMDLJ: number;
}

interface StarRow {
  DJKHHFLNAPM: number;
  EHJJBAKIGJC: number;
  DHNILHEPPFN: number;
  CNEIMCDGJOJ: number;
}

/**
 * Maps the obfuscated ZenlessData fields and keeps only the numbers the engine
 * needs. The mapping is verified against the documented example values:
 * Lv.60 main 94090 / break 5 main 44610 / break 5 secondary 15000.
 */
function buildEngineScaling(issues: ValidationIssue[]): EngineScalingTable {
  const table: EngineScalingTable = { levels: {}, stars: {} };
  const levelFile = join(RAW_ZD, 'WeaponLevelTemplateTb.json');
  const starFile = join(RAW_ZD, 'WeaponStarTemplateTb.json');
  if (!existsSync(levelFile) || !existsSync(starFile)) {
    issues.push({ severity: 'warning', code: 'engine_scaling_missing', message: 'ZenlessData engine templates are not collected; engine scaling falls back to max-level values' });
    return table;
  }
  const levelRows = readJson<{ LKBLDNAAJBB: LevelRow[] }>(levelFile).LKBLDNAAJBB;
  const starRows = readJson<{ LKBLDNAAJBB: StarRow[] }>(starFile).LKBLDNAAJBB;
  for (const row of levelRows) {
    const rarity = String(row.DJKHHFLNAPM);
    const levels = (table.levels[rarity] ??= []);
    levels[row.DKAPIDHMENN] = row.JEPKKFHMDLJ;
  }
  for (const row of starRows) {
    const rarity = String(row.DJKHHFLNAPM);
    const stars = (table.stars[rarity] ??= {});
    stars[String(row.EHJJBAKIGJC)] = { main: row.DHNILHEPPFN, secondary: row.CNEIMCDGJOJ };
  }
  const check = table.stars['4']?.['5'];
  if (!check || check.main !== 44610 || check.secondary !== 15000) {
    issues.push({ severity: 'error', code: 'engine_scaling_unexpected', message: 'Engine star template does not match the documented multiplier values' });
  }
  if (table.levels['4']?.[60] !== 94090) {
    issues.push({ severity: 'error', code: 'engine_scaling_unexpected', message: 'Engine level template does not match the documented Lv.60 multiplier' });
  }
  return table;
}

const ENEMY_RESISTANCE_STATS: ReadonlyArray<readonly [string, ElementKey]> = [
  ['physical_damage_res', 'physical'],
  ['fire_damage_res', 'fire'],
  ['ice_damage_res', 'ice'],
  ['electric_damage_res', 'electric'],
  ['ether_damage_res', 'ether'],
  ['wind_damage_res', 'wind'],
  ['lumina_damage_res', 'lumina'],
];

function toCurve(raw: { curve?: number[]; ratio?: number } | undefined): EnemyCurve | null {
  if (!raw || !Array.isArray(raw.curve) || raw.curve.length === 0) return null;
  const ratio = Number(raw.ratio);
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  const values = raw.curve.map(Number);
  if (values.some((v) => !Number.isFinite(v) || v <= 0)) return null;
  return { values, ratio };
}

/** Normalize Nanoka monster cards. Each card uses its primary `monster_id` variant. */
function buildEnemies(issues: ValidationIssue[]): EnemyRecord[] {
  const root = join(RAW_NANOKA, 'monster_details');
  const manifestFile = join(root, 'manifest.json');
  if (!existsSync(manifestFile)) {
    issues.push({ severity: 'info', code: 'enemy_data_missing', message: 'Nanoka monster detail snapshot is missing; enemy dataset stays empty' });
    return [];
  }
  const manifest = readJson<{ snapshot_dir: string | null }>(manifestFile);
  if (!manifest.snapshot_dir) return [];
  const dir = join(root, manifest.snapshot_dir);
  const listFile = join(dir, 'monster_list.json');
  if (!existsSync(listFile)) {
    issues.push({ severity: 'warning', code: 'enemy_list_missing', message: `Monster list is missing: ${listFile}` });
    return [];
  }
  const savedList = readJson<{
    url: string;
    fetched_at: string;
    game_version: string;
    build: string;
    payload: Record<string, NanokaMonsterCard>;
  }>(listFile);

  const details = new Map<number, SavedMonsterDetail>();
  for (const file of readdirSync(dir).filter((f) => /^\d+\.json$/.test(f))) {
    const saved = readJson<SavedMonsterDetail>(join(dir, file));
    if (saved.payload?.id !== undefined) details.set(saved.payload.id, saved);
  }

  const enemies: EnemyRecord[] = [];
  let skippedNoInfo = 0;
  let fallbackVariant = 0;
  for (const [rawId, card] of Object.entries(savedList.payload)) {
    const saved = details.get(Number(rawId));
    if (!saved) {
      issues.push({ severity: 'warning', code: 'monster_detail_missing', message: `No detail file for monster card ${rawId}`, entity: enemyId(rawId) });
      continue;
    }
    const detail = saved.payload;
    const primary = detail.monster_info[String(detail.monster_id)];
    const info = primary ?? Object.values(detail.monster_info)[0];
    if (!info) {
      skippedNoInfo += 1;
      continue;
    }
    if (!primary) fallbackVariant += 1;
    const curves = {
      hp: toCurve(info.curves?.hp),
      attack: toCurve(info.curves?.attack),
      defence: toCurve(info.curves?.defence),
      stun: toCurve(info.curves?.stun),
    };
    const baseHp = Number(info.stats.hp ?? 0);
    const baseAtk = Number(info.stats.attack ?? 0);
    const baseDef = Number(info.stats.defence ?? 0);
    const baseDaze = Number(info.stats.stun ?? 0);
    if (!curves.hp || !curves.attack || !curves.defence || !curves.stun || !(baseHp > 0) || !(baseAtk > 0) || !Number.isFinite(baseDef) || baseDef < 0 || !(baseDaze > 0)) {
      issues.push({ severity: 'warning', code: 'enemy_stats_incomplete', message: `Monster card ${rawId} is missing stats or level curves`, entity: enemyId(rawId) });
      continue;
    }

    const resistance: Partial<Record<ElementKey, number>> = {};
    for (const [statKey, element] of ENEMY_RESISTANCE_STATS) {
      const raw = Number(info.stats[statKey] ?? 0);
      if (Number.isFinite(raw) && raw !== 0) resistance[element] = raw / 10000;
    }
    const weakness = (Object.entries(resistance) as Array<[ElementKey, number]>)
      .filter(([, value]) => value < 0)
      .map(([element]) => element);

    const name = card.en ?? detail.name;
    const detailSource = makeSource({
      source_site: 'nanoka',
      source_url: saved.url,
      source_type: 'public_api',
      collected_at: saved.fetched_at,
      game_version: saved.game_version,
      source_version: saved.build,
      confidence: 'single_source',
      verification_status: 'partially_verified',
      notes: `Enemy base HP/ATK/DEF/daze, level curves and elemental resistance for primary variant ${detail.monster_id}.`,
    });
    const listSource = makeSource({
      source_site: 'nanoka',
      source_url: savedList.url,
      source_type: 'embedded_json',
      collected_at: savedList.fetched_at,
      game_version: savedList.game_version,
      source_version: savedList.build,
      confidence: 'single_source',
      verification_status: 'partially_verified',
      notes: 'Monster card names, rarity, category and localized descriptions.',
    });

    enemies.push({
      id: enemyId(rawId),
      gameId: rawId,
      variantId: detail.monster_id,
      name,
      names: {
        en: name,
        ...(card.ko ? { ko: card.ko } : {}),
        ...(card.zh ? { zh: card.zh } : {}),
        ...(card.ja ? { ja: card.ja } : {}),
      },
      rarity: card.rarity ?? detail.rarity ?? 0,
      category: detail.group_desc ?? '',
      kind: info.type ?? 'Monster',
      tags: info.tag ?? [],
      weakness,
      level: 1,
      baseHp,
      baseAtk,
      baseDef,
      baseDaze,
      resistance,
      curves: { hp: curves.hp, attack: curves.attack, defence: curves.defence, stun: curves.stun },
      sources: [detailSource, listSource],
      synthetic: false,
    });
  }

  enemies.sort((a, b) => Number(a.gameId) - Number(b.gameId));
  if (skippedNoInfo > 0) {
    issues.push({ severity: 'info', code: 'enemy_cards_without_stats', message: `${skippedNoInfo} monster cards have no monster_info data and were skipped` });
  }
  if (fallbackVariant > 0) {
    issues.push({ severity: 'info', code: 'enemy_variant_fallback', message: `${fallbackVariant} monster cards use their first listed variant because their primary monster id is not in monster_info` });
  }
  if (enemies.length > 0) {
    issues.push({ severity: 'info', code: 'enemy_data', message: `Enemies: ${enemies.length} cards with base stats, level curves and resistances` });
  }
  return enemies;
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  const dir = nanokaDir();
  const nanokaManifest = readJson<{ game_version: string | null }>(join(RAW_NANOKA, 'manifest.json'));
  const gameVersion = nanokaManifest.game_version ?? 'unknown';

  const roster = readJson<NanokaFile<Record<string, RosterEntry>>>(join(dir, 'character_index.json')).payloads[0] ?? {};
  const suitsRaw = readJson<NanokaFile<Record<string, NanokaSuit>>>(join(dir, 'equipment.json')).payloads[0] ?? {};
  const weaponsRaw = readJson<NanokaFile<Record<string, NanokaWeapon>>>(join(dir, 'weapons.json')).payloads[0] ?? {};

  const avatars = readJson<Record<string, EnkaAvatar>>(join(RAW_ENKA, 'avatars.json'));
  const enkaWeapons = readJson<Record<string, EnkaWeapon>>(join(RAW_ENKA, 'weapons.json'));
  const enkaEquipment = readJson<EnkaEquipment>(join(RAW_ENKA, 'equipments.json'));
  const issues: ValidationIssue[] = [];
  const weaponDetails = loadWeaponDetails(issues);
  const enkaManifest = readJson<{ entries: Array<{ file: string; sha256: string; fetched_at: string; url: string }> }>(
    join(RAW_ENKA, 'manifest.json'),
  );
  const enkaEntry = (file: string) => enkaManifest.entries.find((e) => e.file === file) ?? enkaManifest.entries[0];

  const engineScaling = buildEngineScaling(issues);
  const detailFiles = readdirSync(dir).filter((f) => /^character_\d+\.json$/.test(f));

  const characters: CharacterRecord[] = [];
  for (const file of detailFiles) {
    const saved = readJson<NanokaFile<NanokaDetail | Record<string, NanokaDetail>>>(join(dir, file));
    // The detail page embeds the roster at payload 0 and the detail at payload 1.
    const candidates = saved.payloads as unknown[];
    const detail = candidates.find((p) => p && typeof p === 'object' && 'id' in (p as object) && 'stats' in (p as object)) as NanokaDetail | undefined;
    if (!detail) {
      issues.push({ severity: 'warning', code: 'nanoka_detail_missing', message: `${file} has no detail payload`, entity: file });
      continue;
    }
    const gameId = detail.id;
    const enka = avatars[String(gameId)];
    const entry = roster[String(gameId)];
    if (!enka) {
      // Nanoka's 3.5.1 snapshot carries two unreleased/test avatar entries without
      // localized names. They have no Enka props and are not playable roster data.
      const placeholder = detail.name.startsWith('Avatar_') || Boolean(entry?.zh?.includes('Test'));
      issues.push({
        severity: placeholder ? 'info' : 'error',
        code: placeholder ? 'nanoka_placeholder_character' : 'enka_avatar_missing',
        message: placeholder
          ? `Skipped unreleased/test character entry ${gameId} (${detail.name})`
          : `No Enka avatar for ${gameId}`,
        entity: characterId(gameId),
      });
      continue;
    }
    const nanokaAt = makeSource({
      source_site: 'nanoka',
      source_url: saved.url,
      source_type: 'embedded_json',
      collected_at: saved.fetched_at,
      game_version: gameVersion,
      source_version: gameVersion,
      confidence: 'single_source',
      verification_status: 'partially_verified',
      notes: 'Display text, skills, passives, core levels and recommended sets.',
    });
    const enkaSource = makeSource({
      source_site: 'enka',
      source_url: `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/avatars.json`,
      source_type: 'github_store',
      collected_at: enkaEntry('avatars.json')?.fetched_at ?? new Date().toISOString(),
      game_version: gameVersion,
      source_version: enkaEntry('avatars.json')?.sha256?.slice(0, 12) ?? null,
      confidence: 'single_source',
      verification_status: 'verified',
      notes: 'Numeric base/growth/promotion/core props used as the calculation source.',
    });

    // Cross-check the Nanoka breakthrough table against Enka promotion props.
    const nanokaBreakthrough = Object.entries(detail.level ?? {}).map(([phase, v]) => ({
      phase: Number(phase),
      levelMax: v.level_max,
      hp: v.hp_max,
      atk: v.attack,
      def: v.defence,
    }));
    nanokaBreakthrough.sort((a, b) => a.phase - b.phase);
    for (const row of nanokaBreakthrough) {
      const promo = enka.PromotionProps[row.phase - 1];
      if (!promo) continue;
      if ((promo['11101'] ?? 0) !== row.hp || (promo['12101'] ?? 0) !== row.atk || (promo['13101'] ?? 0) !== row.def) {
        issues.push({
          severity: 'warning',
          code: 'promotion_mismatch',
          message: `phase ${row.phase}: nanoka hp/atk/def ${row.hp}/${row.atk}/${row.def} vs enka ${promo['11101']}/${promo['12101']}/${promo['13101']}`,
          entity: characterId(gameId),
        });
      }
    }

    const skillMoves = buildSkillMoves(detail, gameId, loadZsimMotion());
    const skills: CharacterSkillText[] = [];
    for (const [slot, block] of Object.entries(detail.skill ?? {})) {
      for (const item of block.description ?? []) {
        skills.push({
          slot: slot as SkillSlot,
          name: stripMarkup(item.name),
          description: stripMarkup(item.desc),
          element: normalizeElement(enka.ElementTypes[0]),
          hitType: null,
        });
      }
    }

    const coreByLevel = new Map<number, CharacterCoreLevel>();
    for (const p of Object.values(detail.passive?.level ?? {})) {
      const existing = coreByLevel.get(p.level);
      if (existing) {
        existing.names.push(...p.name.map(stripMarkup));
        existing.descriptions.push(...p.desc.map(stripMarkup));
      } else {
        coreByLevel.set(p.level, { level: p.level, names: p.name.map(stripMarkup), descriptions: p.desc.map(stripMarkup) });
      }
    }
    const coreLevels: CharacterCoreLevel[] = [...coreByLevel.values()].sort((a, b) => a.level - b.level);

    const mindscapes: CharacterMindscape[] = Object.values(detail.talent ?? {})
      .map((t) => ({ level: t.level, name: stripMarkup(t.name), description: stripMarkup(t.desc) }))
      .sort((a, b) => a.level - b.level);

    const recommend = (detail as unknown as { fairy_recommend?: { slot4?: number; slot2?: number } }).fairy_recommend;
    const recommendedDiscSets = unique([recommend?.slot4, recommend?.slot2].filter((v): v is number => typeof v === 'number'));

    characters.push({
      id: characterId(gameId),
      gameId,
      names: {
        en: entry?.en ?? detail.name,
        ...(entry?.ko ? { ko: entry.ko } : {}),
        ...(entry?.zh ? { zh: entry.zh } : {}),
        ...(entry?.ja ? { ja: entry.ja } : {}),
      },
      rarity: enka.Rarity >= 4 ? 4 : 3,
      element: (() => {
        const fromEnka = normalizeElement(enka.ElementTypes[0]);
        if (fromEnka !== 'unknown') return fromEnka;
        const fromNanoka = normalizeElement(Object.values(detail.element_type ?? {})[0]);
        return fromNanoka;
      })(),
      profession: (() => {
        const fromEnka = normalizeProfession(enka.ProfessionType);
        if (fromEnka !== 'unknown') return fromEnka;
        return normalizeProfession(Object.values(detail.weapon_type ?? {})[0]);
      })(),
      faction: Object.values(detail.camp ?? {})[0] ?? null,
      baseProps: enka.BaseProps,
      growthProps: enka.GrowthProps,
      promotionProps: enka.PromotionProps,
      coreEnhancementProps: enka.CoreEnhancementProps,
      levelBreakthrough: nanokaBreakthrough,
      skills,
      skillMoves,
      coreLevels,
      mindscapes,
      recommendedDiscSets,
      sources: [enkaSource, nanokaAt],
    });

    if (entry?.rank && (entry.rank === 4) !== (enka.Rarity >= 4)) {
      issues.push({
        severity: 'warning',
        code: 'rarity_mismatch',
        message: `nanoka rank ${entry.rank} vs enka rarity ${enka.Rarity}`,
        entity: characterId(gameId),
      });
    }
  }

  characters.sort((a, b) => a.gameId - b.gameId);

  // Engines: union of Enka and Nanoka ids.
  const engineIds = unique([...Object.keys(enkaWeapons), ...Object.keys(weaponsRaw)]).sort((a, b) => Number(a) - Number(b));
  const engines: EngineRecord[] = [];
  for (const id of engineIds) {
    const enka = enkaWeapons[id];
    const nanoka = weaponsRaw[id];
    if (!enka && !nanoka) continue;
    if (!nanoka) {
      issues.push({ severity: 'warning', code: 'engine_name_missing', message: `Engine ${id} has no Nanoka display data`, entity: engineId(id) });
    }
    const weaponDetail = weaponDetails.get(Number(id));
    const displayName = nanoka?.en ?? weaponDetail?.detail.name ?? `W-Engine ${id}`;
    const passive = weaponDetail
      ? parseEnginePassive({
          engineId: engineId(id),
          displayName,
          talents: weaponDetail.detail.talents ?? {},
          sourceReference: weaponDetail.url,
        })
      : null;
    const secondary = enka ? convertSecondary(enka.SecondaryStat.PropertyId, enka.SecondaryStat.PropertyValue) : { stat: null, value: 0 };
    const sources = [];
    if (enka) {
      sources.push(
        makeSource({
          source_site: 'enka',
          source_url: `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/weapons.json`,
          source_type: 'github_store',
          collected_at: enkaEntry('weapons.json')?.fetched_at ?? new Date().toISOString(),
          game_version: gameVersion,
          source_version: enkaEntry('weapons.json')?.sha256?.slice(0, 12) ?? null,
          confidence: 'single_source',
          verification_status: 'verified',
          notes: 'Base ATK at Lv.1, secondary stat and rarity.',
        }),
      );
    }
    if (nanoka) {
      sources.push(
        makeSource({
          source_site: 'nanoka',
          source_url: readJson<NanokaFile<unknown>>(join(dir, 'weapons.json')).url,
          source_type: 'embedded_json',
          collected_at: readJson<NanokaFile<unknown>>(join(dir, 'weapons.json')).fetched_at,
          game_version: gameVersion,
          source_version: gameVersion,
          confidence: 'single_source',
          verification_status: 'partially_verified',
          notes: 'Max-level base ATK and localized names.',
        }),
      );
    }
    if (weaponDetail) {
      sources.push(
        makeSource({
          source_site: 'nanoka',
          source_url: weaponDetail.url,
          source_type: 'public_api',
          collected_at: weaponDetail.fetched_at,
          game_version: weaponDetail.game_version,
          source_version: weaponDetail.build,
          confidence: 'single_source',
          verification_status: 'partially_verified',
          notes: 'W-Engine passive text per refinement. Numeric engine stats still use the 3.5.1 snapshot.',
        }),
      );
    }
    engines.push({
      id: engineId(id),
      gameId: Number(id),
      names: {
        en: displayName,
        ...(nanoka?.ko ? { ko: nanoka.ko } : {}),
        ...(nanoka?.zh ? { zh: nanoka.zh } : {}),
        ...(nanoka?.ja ? { ja: nanoka.ja } : {}),
      },
      rarity: enka?.Rarity ?? nanoka?.rank ?? 2,
      profession: normalizeProfession(enka?.ProfessionType),
      mainStatPropertyId: enka?.MainStat.PropertyId ?? null,
      secondaryPropertyId: enka?.SecondaryStat.PropertyId ?? null,
      baseAtkMax: nanoka?.atk ?? Math.round((enka?.MainStat.PropertyValue ?? 0) * 14.87),
      mainStatBase: enka?.MainStat.PropertyValue ?? 0,
      secondaryStat: secondary.stat,
      secondaryRaw: secondary.value,
      secondaryText: nanoka?.sub ?? null,
      effectText: passive?.levels[0]?.description ?? null,
      passive,
      sources,
    });
  }

  const passiveRows = engines.map((engine) => {
    const effectCount = engine.passive?.levels.reduce((sum, level) => sum + level.effects.length, 0) ?? 0;
    const status = !engine.passive ? 'missing_text' : effectCount > 0 ? 'with_effects' : 'text_only';
    return { id: engine.id, name: engine.names.en, status, effectCount, text: engine.effectText };
  });
  const withText = passiveRows.filter((row) => row.status !== 'missing_text').length;
  const withEffects = passiveRows.filter((row) => row.status === 'with_effects').length;
  const textOnly = passiveRows.filter((row) => row.status === 'text_only').length;
  const missingText = passiveRows.filter((row) => row.status === 'missing_text').length;
  const detailManifestFile = join(RAW_NANOKA, 'weapon_details', 'manifest.json');
  const detailManifest = existsSync(detailManifestFile)
    ? readJson<{ build: string | null; game_version: string | null }>(detailManifestFile)
    : null;
  mkdirSync(join(ROOT, 'reports'), { recursive: true });
  writeFileSync(
    join(ROOT, 'reports', 'engine_passives.json'),
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        source: 'Nanoka W-Engine detail route',
        build: detailManifest?.build ?? null,
        game_version: detailManifest?.game_version ?? null,
        totals: {
          engines: engines.length,
          with_text: withText,
          with_effects: withEffects,
          text_only: textOnly,
          missing_text: missingText,
        },
        engines: passiveRows,
      },
      null,
      2,
    ),
  );
  issues.push({
    severity: 'info',
    code: 'engine_passives',
    message: `Engine passives: ${withEffects} with auto effects, ${textOnly} text only (conditional or unsupported), ${missingText} missing text`,
  });

  // Drive disc sets (Enka) + text (Nanoka).
  const discSets: DiscSetRecord[] = [];
  const suitIds = unique([...Object.keys(enkaEquipment.Suits), ...Object.keys(suitsRaw)]).sort((a, b) => Number(a) - Number(b));
  for (const id of suitIds) {
    const enka = enkaEquipment.Suits[id];
    const nanoka = suitsRaw[id];
    const twoPieceText = nanoka?.en.desc2 ? stripMarkup(nanoka.en.desc2) : '';
    const fourPieceText = nanoka?.en.desc4 ? stripMarkup(nanoka.en.desc4) : '';
    const sources = [];
    if (enka) {
      sources.push(
        makeSource({
          source_site: 'enka',
          source_url: `https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/equipments.json`,
          source_type: 'github_store',
          collected_at: enkaEntry('equipments.json')?.fetched_at ?? new Date().toISOString(),
          game_version: gameVersion,
          source_version: enkaEntry('equipments.json')?.sha256?.slice(0, 12) ?? null,
          confidence: 'single_source',
          verification_status: 'verified',
          notes: 'Unconditional 2-piece set stats.',
        }),
      );
    }
    if (nanoka) {
      sources.push(
        makeSource({
          source_site: 'nanoka',
          source_url: readJson<NanokaFile<unknown>>(join(dir, 'equipment.json')).url,
          source_type: 'embedded_json',
          collected_at: readJson<NanokaFile<unknown>>(join(dir, 'equipment.json')).fetched_at,
          game_version: gameVersion,
          source_version: gameVersion,
          confidence: 'single_source',
          verification_status: 'partially_verified',
          notes: 'Localized set effect text.',
        }),
      );
    }
    discSets.push({
      id: discSetId(id),
      gameId: Number(id),
      names: { en: nanoka?.en.name ?? enka?.Name ?? `Drive Disc Set ${id}` },
      twoPieceText,
      fourPieceText,
      twoPieceStats: convertSetBonus(enka?.SetBonusProps),
      sources,
    });
  }

  const discItems: DiscItemRecord[] = Object.entries(enkaEquipment.Items).map(([id, item]) => {
    const suffix = Number(id.slice(-1));
    return {
      id: `zzz:discitem:${id}`,
      gameId: Number(id),
      setId: discSetId(item.SuitId),
      slot: suffix >= 1 && suffix <= 6 ? suffix : 0,
      rarity: item.Rarity,
    };
  });

  const enemies = buildEnemies(issues);
  const assaultFile = join(OUT, 'assault.json');
  const assault = existsSync(assaultFile)
    ? readJson<{
        collected_at: string;
        seasons: unknown[];
        score: { bars: unknown[] };
        sources: Record<string, { url: string }>;
      }>(assaultFile)
    : null;
  const monsterManifestFile = join(RAW_NANOKA, 'monster_details', 'manifest.json');
  const monsterManifest = existsSync(monsterManifestFile)
    ? readJson<{ collected_at: string | null; list_url: string | null; build: string | null }>(monsterManifestFile)
    : null;

  const manifest: DatasetManifest = {
    dataset_version: `0.3.0+${gameVersion}`,
    game_version: gameVersion,
    generated_at: new Date().toISOString(),
    sources: {
      nanoka: { collected_at: readJson<{ collected_at: string }>(join(RAW_NANOKA, 'manifest.json')).collected_at, url: 'https://zzz.nanoka.cc' },
      ...(monsterManifest
        ? {
            nanoka_monsters: {
              collected_at: monsterManifest.collected_at ?? '',
              url: monsterManifest.list_url ?? 'https://zzz.nanoka.cc/monster',
            },
          }
        : {}),
      enka: { collected_at: enkaManifest.entries[0]?.fetched_at ?? '', url: 'https://github.com/EnkaNetwork/API-docs' },
      ...(assault
        ? {
            assault: {
              collected_at: assault.collected_at,
              url: assault.sources.calculator?.url ?? 'https://docs.google.com/spreadsheets/d/135f_Nq_LW8QUEg1e6pE1JFWPEICoqaf0GOgZPBuanKw',
            },
          }
        : {}),
    },
    counts: {
      characters: characters.length,
      engines: engines.length,
      discSets: discSets.length,
      discItems: discItems.length,
      enemies: enemies.length,
      skills: characters.reduce((sum, c) => sum + c.skills.length, 0),
      skillMoves: characters.reduce((sum, c) => sum + c.skillMoves.length, 0),
      skillHits: characters.reduce((sum, c) => sum + c.skillMoves.reduce((n, m) => n + m.hits.length, 0), 0),
      coreLevels: characters.reduce((sum, c) => sum + c.coreLevels.length, 0),
      enginePassives: withText,
      engineAutoEffects: withEffects,
      assaultSeasons: assault?.seasons.length ?? 0,
      assaultScoreBars: assault?.score.bars.length ?? 0,
    },
  };

  writeFileSync(join(OUT, 'characters.json'), JSON.stringify(characters, null, 1));
  writeFileSync(join(OUT, 'engines.json'), JSON.stringify(engines, null, 1));
  writeFileSync(join(OUT, 'disc_sets.json'), JSON.stringify(discSets, null, 1));
  writeFileSync(join(OUT, 'disc_items.json'), JSON.stringify(discItems, null, 1));
  writeFileSync(join(OUT, 'engine_scaling.json'), JSON.stringify(engineScaling, null, 1));
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(OUT, 'enemies.json'), JSON.stringify(enemies, null, 1));
  writeFileSync(join(OUT, 'effects.json'), JSON.stringify([], null, 1));
  writeFileSync(join(OUT, 'validation_report.json'), JSON.stringify({ generated_at: new Date().toISOString(), issues }, null, 2));

  console.log(`characters: ${characters.length}`);
  console.log(`engines: ${engines.length}`);
  console.log(`engine passives: ${withText} text, ${withEffects} with auto effects, ${textOnly} text only`);
  console.log(`disc sets: ${discSets.length}, disc items: ${discItems.length}, enemies: ${enemies.length}`);
  console.log(`skill moves: ${characters.reduce((sum, c) => sum + c.skillMoves.length, 0)}`);
  console.log(`assault: ${assault?.seasons.length ?? 0} seasons, ${assault?.score.bars.length ?? 0} score bars`);
  console.log(`validation issues: ${issues.length}`);
}

main();
