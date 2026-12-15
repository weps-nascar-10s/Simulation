import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { findBossDef } from '../src/sim/assault.ts';
import type { CharacterRecord, EffectDefinition, PartyPreset } from '../src/domain/types.ts';

const root = process.cwd();
const siteDir = join(root, 'site');
const dataset = loadDataset(root);
const index = indexDataset(dataset);
const preset = JSON.parse(readFileSync(join(root, 'data', 'presets', 'example_party.json'), 'utf8')) as PartyPreset;
const party = resolvePartySnapshot(index, preset);

function sumCombatEffect(effects: EffectDefinition[], target: string): number {
  return effects
    .filter((effect) => effect.target_stat === target && effect.trigger === 'always' && effect.condition == null)
    .reduce((sum, effect) => sum + effect.magnitude, 0);
}

function skillMovesOf(record: { skillMoves: CharacterRecord['skillMoves'] }) {
  return record.skillMoves.map((move) => ({
    id: move.id,
    slot: move.slot,
    name: move.name,
    basePercent: move.basePercent,
    growthPercent: move.growthPercent,
    maxLevel: move.maxLevel,
  }));
}

const characters = party.characters.map((snapshot) => {
  const record = index.characters.get(snapshot.characterId);
  if (!record) throw new Error(`Missing character record: ${snapshot.characterId}`);
  const combatEffects = [
    ...(snapshot.enginePassive?.effects ?? []),
    ...snapshot.manualCombatEffects,
  ];
  return {
    id: snapshot.characterId,
    name: snapshot.characterName,
    element: snapshot.element,
    level: snapshot.level,
    atk: snapshot.townStats.atk,
    critRate: snapshot.townStats.critRate,
    critDmg: snapshot.townStats.critDmg,
    penRatio: snapshot.townStats.penRatio,
    penFlat: snapshot.townStats.penFlat,
    anomalyMastery: snapshot.townStats.anomalyMastery,
    dmgBonus: sumCombatEffect(combatEffects, 'dmgBonus'),
    resPen: sumCombatEffect(combatEffects, 'resPen'),
    defReduction: sumCombatEffect(combatEffects, 'defIgnore'),
    stunDmgBonus: sumCombatEffect(combatEffects, 'stunDmgBonus'),
    anomalyDmgBonus: sumCombatEffect(combatEffects, 'anomalyDmgBonus'),
    skillMoves: skillMovesOf(record),
  };
});

const skillCharacters = dataset.characters.map((record) => ({
  id: record.id,
  name: record.names.en,
  element: record.element,
  skillMoves: skillMovesOf(record),
}));

const data = {
  meta: {
    datasetVersion: dataset.manifest.dataset_version,
    gameVersion: dataset.manifest.game_version,
    generatedAt: new Date().toISOString(),
  },
  seasons: dataset.assault.seasons.map((season) => ({
    season: season.season,
    bosses: season.bosses.map((boss) => ({
      name: boss.name,
      hp: boss.hp,
      def: findBossDef(index, boss.name)?.def ?? null,
    })),
  })),
  score: {
    maxDamageScore: dataset.assault.score.max_damage_score,
    totalHpMultiplier: dataset.assault.score.total_hp_multiplier,
    thresholds: dataset.assault.score.thresholds,
    adversityThresholds: dataset.assault.score.adversity_thresholds,
    bars: dataset.assault.score.bars.map((bar) => ({
      hpMultiplier: bar.hp_multiplier,
      points: bar.points,
      cumulativePoints: bar.cumulative_points,
      cumulativeHpFraction: bar.cumulative_hp_fraction,
    })),
  },
  preset: {
    name: party.presetName,
    characters,
  },
  skillCharacters,
};

mkdirSync(siteDir, { recursive: true });
writeFileSync(join(siteDir, 'data.js'), `window.SITE_DATA = ${JSON.stringify(data, null, 2)};\n`);
writeFileSync(join(siteDir, 'style.css'), readFileSync(join(root, 'web', 'style.css'), 'utf8'));

console.log(`site data: ${data.seasons.length} seasons, ${data.score.bars.length} bars, ${characters.length} preset characters, ${skillCharacters.length} skill characters`);
console.log(`wrote ${join('site', 'data.js')} and ${join('site', 'style.css')}`);
