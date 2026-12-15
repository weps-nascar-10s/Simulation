/**
 * Coverage report: what the collected dataset actually contains.
 * Usage: node scripts/report.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadDataset } from '../src/data/dataset.ts';

const dataset = loadDataset();
const elementCounts: Record<string, number> = {};
const professionCounts: Record<string, number> = {};
let skills = 0;
let skillMoves = 0;
let skillHits = 0;
let charsWithSkillMoves = 0;
let coreLevels = 0;
let mindscapes = 0;
let charsWithFaction = 0;
let charsWithRecommendations = 0;

for (const c of dataset.characters) {
  elementCounts[c.element] = (elementCounts[c.element] ?? 0) + 1;
  professionCounts[c.profession] = (professionCounts[c.profession] ?? 0) + 1;
  skills += c.skills.length;
  skillMoves += c.skillMoves.length;
  skillHits += c.skillMoves.reduce((sum, move) => sum + move.hits.length, 0);
  if (c.skillMoves.length > 0) charsWithSkillMoves += 1;
  coreLevels += c.coreLevels.length;
  mindscapes += c.mindscapes.length;
  if (c.faction) charsWithFaction += 1;
  if (c.recommendedDiscSets.length > 0) charsWithRecommendations += 1;
}

const coverage = {
  generated_at: new Date().toISOString(),
  game_version: dataset.manifest.game_version,
  dataset_version: dataset.manifest.dataset_version,
  counts: {
    characters: dataset.characters.length,
    skills,
    skillMoves,
    skillHits,
    coreLevels,
    mindscapes,
    engines: dataset.engines.length,
    discSets: dataset.discSets.length,
    discItems: dataset.discItems.length,
    enemies: dataset.enemies.length,
    effects: dataset.effects.length,
    assaultSeasons: dataset.assault.seasons.length,
    assaultBosses: dataset.assault.seasons.reduce((sum, season) => sum + season.bosses.length, 0),
    assaultScoreBars: dataset.assault.score.bars.length,
    assaultAnomalyElements: dataset.assault.anomaly.elements.length,
  },
  completeness: {
    charactersWithFaction: charsWithFaction,
    charactersWithSkillMoves: charsWithSkillMoves,
    charactersWithRecommendedSets: charsWithRecommendations,
    enginesWithPassiveText: dataset.engines.filter((e) => e.effectText !== null).length,
    enginesWithPassiveEffects: dataset.engines.filter((e) => e.passive?.levels.some((l) => l.effects.length > 0)).length,
    enginePassiveEffectRecords: dataset.engines.reduce(
      (sum, e) => sum + (e.passive?.levels.reduce((levelSum, l) => levelSum + l.effects.length, 0) ?? 0),
      0,
    ),
    discSetsWith2pcText: dataset.discSets.filter((s) => s.twoPieceText.length > 0).length,
    discSetsWith4pcText: dataset.discSets.filter((s) => s.fourPieceText.length > 0).length,
    discSetsWithNumeric2pc: dataset.discSets.filter((s) => Object.keys(s.twoPieceStats).length > 0).length,
    enemiesWithLevelCurves: dataset.enemies.filter(
      (e) => e.curves.hp.values.length > 0 && e.curves.attack.values.length > 0 && e.curves.defence.values.length > 0 && e.curves.stun.values.length > 0,
    ).length,
    enemiesWithResistance: dataset.enemies.filter((e) => Object.keys(e.resistance).length > 0).length,
    enemiesWithWeakness: dataset.enemies.filter((e) => e.weakness.length > 0).length,
    assaultSeasonsWithBosses: dataset.assault.seasons.filter((s) => s.bosses.length > 0).length,
    assaultEmptySeasons: dataset.assault.empty_seasons.length,
  },
  enemiesByRarity: dataset.enemies.reduce<Record<string, number>>((acc, e) => {
    const key = String(e.rarity);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {}),
  byElement: elementCounts,
  byProfession: professionCounts,
};

mkdirSync(join(process.cwd(), 'reports'), { recursive: true });
writeFileSync(join(process.cwd(), 'reports', 'coverage.json'), JSON.stringify(coverage, null, 2));
console.log(JSON.stringify(coverage, null, 2));
