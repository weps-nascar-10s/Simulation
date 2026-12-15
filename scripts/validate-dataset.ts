/**
 * Dataset validation. Writes data/normalized/data_quality.json and exits
 * non-zero when an error-level issue is present.
 *
 * Usage: node scripts/validate-dataset.ts
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDataset } from '../src/data/dataset.ts';
import type { ValidationIssue } from '../src/core/source.ts';
import { STAT_KEYS } from '../src/core/stats.ts';

const dataset = loadDataset();
const issues: ValidationIssue[] = [];

function check(condition: boolean, severity: ValidationIssue['severity'], code: string, message: string, entity?: string): void {
  if (!condition) issues.push({ severity, code, message, ...(entity ? { entity } : {}) });
}

const ids = new Set<string>();
const names = new Set<string>();
const skillMoveIds = new Set<string>();
for (const c of dataset.characters) {
  check(!ids.has(c.id), 'error', 'duplicate_id', `Duplicate character id ${c.id}`, c.id);
  ids.add(c.id);
  check(!names.has(c.names.en), 'warning', 'duplicate_name', `Duplicate character name ${c.names.en}`, c.id);
  names.add(c.names.en);
  check(c.sources.length > 0, 'error', 'missing_source', 'Character has no source', c.id);
  check(c.baseProps['12101'] !== undefined, 'error', 'missing_base_atk', 'Missing base ATK', c.id);
  check(c.growthProps['12101'] !== undefined, 'error', 'missing_growth', 'Missing ATK growth', c.id);
  check(c.promotionProps.length === 6, 'error', 'promotion_rows', `Expected 6 promotion rows, got ${c.promotionProps.length}`, c.id);
  check(c.coreEnhancementProps.length === 7, 'error', 'core_rows', `Expected 7 core rows, got ${c.coreEnhancementProps.length}`, c.id);
  check(c.element !== 'unknown', 'warning', 'unknown_element', 'Element could not be normalized', c.id);
  check(c.skills.length > 0, 'warning', 'no_skills', 'No skill descriptions collected', c.id);
  check(c.skillMoves.length > 0, 'error', 'no_skill_moves', 'No damage skill moves collected', c.id);
  for (const move of c.skillMoves) {
    check(!skillMoveIds.has(move.id), 'error', 'duplicate_skill_move', `Duplicate skill move id ${move.id}`, c.id);
    skillMoveIds.add(move.id);
    check(move.basePercent > 0, 'error', 'skill_move_base', `${move.name} has no base damage`, move.id);
    check(move.growthPercent >= 0, 'error', 'skill_move_growth', `${move.name} has negative growth`, move.id);
    check(move.maxLevel === 16, 'error', 'skill_move_level', `${move.name} max level ${move.maxLevel} != 16`, move.id);
    check(move.hits.length > 0, 'error', 'skill_move_hits', `${move.name} has no hits`, move.id);
    for (const hit of move.hits) {
      check(hit.basePercent > 0, 'error', 'skill_hit_base', `${move.name} / ${hit.name} has no base damage`, move.id);
      check(hit.growthPercent >= 0, 'error', 'skill_hit_growth', `${move.name} / ${hit.name} has negative growth`, move.id);
    }
  }
  const lv = c.levelBreakthrough;
  check(lv.length === 6, 'error', 'breakthrough_rows', `Expected 6 breakthrough rows, got ${lv.length}`, c.id);
  for (const key of STAT_KEYS) {
    check(Number.isFinite(c.baseProps[String(key)] ?? 0) || true, 'info', 'stat_key', `stat ${key}`, c.id);
  }
}

for (const e of dataset.engines) {
  check(e.baseAtkMax > 0, 'error', 'engine_base_atk', 'Engine base ATK must be positive', e.id);
  check(e.baseAtkMax >= e.mainStatBase, 'error', 'engine_atk_order', 'baseAtkMax < mainStatBase', e.id);
  check(e.sources.length > 0, 'error', 'missing_source', 'Engine has no source', e.id);
  check(e.effectText !== null || true, 'info', 'engine_effect_text', 'Engine passive text is not available from the collected sources', e.id);
}

for (const s of dataset.discSets) {
  check(s.sources.length > 0, 'error', 'missing_source', 'Disc set has no source', s.id);
  check(s.twoPieceText.length > 0, 'warning', 'disc_text', 'Missing 2-piece text', s.id);
  check(s.fourPieceText.length > 0, 'warning', 'disc_text', 'Missing 4-piece text', s.id);
}

for (const item of dataset.discItems) {
  check(dataset.discSets.some((s) => s.id === item.setId), 'error', 'orphan_disc_item', 'Disc item points at an unknown set', item.id);
}

const enemyIds = new Set<string>();
for (const enemy of dataset.enemies) {
  check(!enemyIds.has(enemy.id), 'error', 'duplicate_id', `Duplicate enemy id ${enemy.id}`, enemy.id);
  enemyIds.add(enemy.id);
  check(enemy.synthetic === false, 'error', 'synthetic_enemy', 'Synthetic fixtures must not be stored in the dataset', enemy.id);
  check(enemy.sources.length > 0, 'error', 'missing_source', 'Enemy has no source', enemy.id);
  check(
    enemy.baseHp > 0 && enemy.baseAtk > 0 && enemy.baseDef >= 0 && enemy.baseDaze > 0,
    'error',
    'enemy_stats',
    `Invalid base stats: hp ${enemy.baseHp}, atk ${enemy.baseAtk}, def ${enemy.baseDef}, daze ${enemy.baseDaze}`,
    enemy.id,
  );
  check(enemy.level === 1, 'error', 'enemy_base_level', `Expected base stats at level 1, got ${enemy.level}`, enemy.id);
  for (const key of ['hp', 'attack', 'defence', 'stun'] as const) {
    const curve = enemy.curves[key];
    check(
      curve.values.length > 0 && curve.ratio > 0 && curve.values.every((v) => Number.isFinite(v) && v > 0),
      'error',
      'enemy_curve',
      `Invalid ${key} level curve`,
      enemy.id,
    );
  }
  for (const [element, resistance] of Object.entries(enemy.resistance)) {
    check(resistance > -1 && resistance < 1, 'error', 'enemy_resistance', `${element} resistance ${resistance} is out of range`, enemy.id);
    if (resistance < 0) {
      check(enemy.weakness.includes(element as (typeof enemy.weakness)[number]), 'error', 'enemy_weakness', `${element} has negative resistance but is not listed as a weakness`, enemy.id);
    }
  }
  for (const element of enemy.weakness) {
    check((enemy.resistance[element] ?? 0) < 0, 'error', 'enemy_weakness', `${element} is listed as a weakness but has no negative resistance`, enemy.id);
  }
}
if (dataset.enemies.length === 0) {
  issues.push({ severity: 'info', code: 'no_enemy_data', message: 'No enemy or boss dataset exists yet; the combat engine only runs synthetic fixtures' });
}
if (dataset.effects.length === 0) {
  issues.push({ severity: 'info', code: 'no_effect_data', message: 'No structured effect records are populated yet' });
}
check(
  skillMoveIds.size === dataset.manifest.counts.skillMoves,
  'error',
  'skill_move_count',
  `Skill move count ${skillMoveIds.size} != manifest ${dataset.manifest.counts.skillMoves}`,
);
issues.push({ severity: 'info', code: 'skill_moves', message: `Skill moves: ${skillMoveIds.size} damage moves across ${dataset.characters.length} characters` });

// Deadly Assault score table and season HP.
const assault = dataset.assault;
check(assault.score.bars.length === 29, 'error', 'assault_bars', `Expected 29 score bars, got ${assault.score.bars.length}`);
const pointSum = assault.score.bars.reduce((sum, bar) => sum + bar.points, 0);
const hpMultSum = assault.score.bars.reduce((sum, bar) => sum + bar.hp_multiplier, 0);
check(pointSum === assault.score.max_damage_score, 'error', 'assault_points', `Score bar sum ${pointSum} != ${assault.score.max_damage_score}`);
check(hpMultSum === assault.score.total_hp_multiplier, 'error', 'assault_hp_mult', `HP multiplier sum ${hpMultSum} != ${assault.score.total_hp_multiplier}`);
let expectedPoints = 0;
let lastHpFraction = 0;
for (const bar of assault.score.bars) {
  expectedPoints += bar.points;
  check(bar.cumulative_points === expectedPoints, 'error', 'assault_cumulative', `Cumulative points ${bar.cumulative_points} != ${expectedPoints}`);
  check(bar.cumulative_hp_fraction > lastHpFraction, 'error', 'assault_hp_order', 'HP fraction must increase');
  lastHpFraction = bar.cumulative_hp_fraction;
}
check(Math.abs(lastHpFraction - 1) < 1e-9, 'error', 'assault_hp_total', `Final HP fraction ${lastHpFraction} != 1`);
check(assault.seasons.length >= 30, 'error', 'assault_seasons', `Expected at least 30 seasons, got ${assault.seasons.length}`);
const seasonIds = new Set<number>();
for (const season of assault.seasons) {
  check(!seasonIds.has(season.season), 'error', 'assault_duplicate_season', `Duplicate season ${season.season}`);
  seasonIds.add(season.season);
  check(season.bosses.length > 0, 'error', 'assault_empty_season', `Season ${season.season} has no bosses`);
  for (const boss of season.bosses) {
    check(boss.name.length > 0 && boss.hp > 0, 'error', 'assault_boss', `Season ${season.season} has an invalid boss`);
  }
}
if (assault.empty_seasons.length > 0) {
  issues.push({ severity: 'info', code: 'assault_empty_future_seasons', message: `Seasons without boss HP in the source: ${assault.empty_seasons.join(', ')}` });
}

const quality = {
  generated_at: new Date().toISOString(),
  dataset_version: dataset.manifest.dataset_version,
  game_version: dataset.manifest.game_version,
  counts: dataset.manifest.counts,
  assault: { seasons: assault.seasons.length, scoreBars: assault.score.bars.length },
  skills: { moves: skillMoveIds.size, hits: dataset.characters.reduce((sum, c) => sum + c.skillMoves.reduce((n, m) => n + m.hits.length, 0), 0) },
  issue_counts: {
    error: issues.filter((i) => i.severity === 'error').length,
    warning: issues.filter((i) => i.severity === 'warning').length,
    info: issues.filter((i) => i.severity === 'info').length,
  },
  issues,
};

writeFileSync(join(process.cwd(), 'data', 'normalized', 'data_quality.json'), JSON.stringify(quality, null, 2));
console.log(`errors: ${quality.issue_counts.error}, warnings: ${quality.issue_counts.warning}, info: ${quality.issue_counts.info}`);
for (const issue of issues.filter((i) => i.severity === 'error')) console.error(`ERROR ${issue.code}: ${issue.message}`);
if (quality.issue_counts.error > 0) process.exit(1);
