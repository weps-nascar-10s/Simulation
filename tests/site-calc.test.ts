import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { runAssaultEstimate } from '../src/sim/assault.ts';
import { partyPreset } from './fixtures.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);

function loadSiteData() {
  const raw = readFileSync(new URL('../site/data.js', import.meta.url), 'utf8');
  const json = raw.replace(/^window\.SITE_DATA\s*=\s*/, '').replace(/;\s*$/, '');
  return JSON.parse(json);
}

test('static site calc matches the Node model for the sheet example', async () => {
  const siteData = loadSiteData();
  const { calculate } = await import('../site/calc.js');

  const boss = siteData.seasons.find((s: any) => s.season === 1).bosses[0];
  const character = {
    name: 'Manual stats',
    element: 'physical',
    level: 60,
    atk: 5449.8,
    critRate: 1,
    critDmg: 2.934,
    dmgBonus: 1.98,
    penRatio: 0,
    penFlat: 36,
    anomalyMastery: 0,
    resPen: 0.35,
    defReduction: 0.41,
    stunDmgBonus: 0.6,
  };

  const site = calculate(siteData, {
    boss: { name: boss.name, hp: boss.hp },
    enemyDef: 952.8,
    character,
    skillCoefficient: 3850,
    rotation: 20,
    time: 180,
    stunUptime: 1,
    anomalyCoefficient: 0,
    resistance: 0,
    mechanic: 0,
    mode: 'trial',
  });

  const node = runAssaultEstimate(index, partyPreset(), {
    season: 1,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 3850,
    rotationTime: 20,
    timeLimit: 180,
    stunUptime: 1,
    enemyDef: 952.8,
    resistance: 0,
    manualStats: {
      atk: 5449.8,
      critRate: 1,
      critDmg: 2.934,
      dmgBonus: 1.98,
      penRatio: 0,
      penFlat: 36,
      anomalyMastery: 0,
      resPen: 0.35,
      defReduction: 0.41,
      stunDmgBonus: 0.6,
      element: 'physical',
      level: 60,
    },
  });

  assert.ok(Math.abs(site.perRotation - node.damage.perRotation) < 1e-6, `perRotation ${site.perRotation} vs ${node.damage.perRotation}`);
  assert.ok(Math.abs(site.total - node.damage.total) < 1e-6);
  assert.ok(Math.abs(site.perRotation - 4194126.657) < 1, `sheet example perRotation ${site.perRotation}`);
  assert.equal(site.damageScore, node.score.damageScore);
  assert.equal(site.totalScore, node.score.totalScore);
  assert.equal(site.rank, node.score.rank);
});

test('static site calc matches the Node model for season 30', async () => {
  const siteData = loadSiteData();
  const { calculate } = await import('../site/calc.js');

  const season = siteData.seasons.find((s: any) => s.season === 30);
  const boss = season.bosses[0];
  const character = siteData.preset.characters[0];
  const preset = JSON.parse(readFileSync(new URL('../data/presets/example_party.json', import.meta.url), 'utf8'));

  const site = calculate(siteData, {
    boss: { name: boss.name, hp: boss.hp },
    enemyDef: boss.def ?? 952.8,
    character,
    skillCoefficient: 971.6 * 2,
    rotation: 20,
    time: 180,
    stunUptime: 1,
    anomalyCoefficient: 0,
    resistance: 0,
    mechanic: 0,
    mode: 'trial',
  });

  const node = runAssaultEstimate(index, preset, {
    season: 30,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 971.6 * 2,
    rotationTime: 20,
    timeLimit: 180,
    stunUptime: 1,
    enemyDef: boss.def ?? undefined,
    resistance: 0,
  });

  assert.ok(Math.abs(site.perRotation - node.damage.perRotation) < 1e-6, `perRotation ${site.perRotation} vs ${node.damage.perRotation}`);
  assert.ok(Math.abs(site.total - node.damage.total) < 1e-6);
  assert.ok(Math.abs(site.perRotation - 3005415) < 5, `season 30 perRotation ${site.perRotation}`);
  assert.equal(site.damageScore, node.score.damageScore);
  assert.equal(site.totalScore, node.score.totalScore);
  assert.equal(site.rank, node.score.rank);
});