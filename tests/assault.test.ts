import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { findBossDef, runAssaultEstimate } from '../src/sim/assault.ts';
import { findAssaultBoss, rankForScore, scoreAssaultDamage } from '../src/score/assault.ts';
import { partyPreset } from './fixtures.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);
const assault = dataset.assault;

test('assault data has the 29-bar score table and season HP', () => {
  assert.equal(assault.score.bars.length, 29);
  assert.equal(assault.score.bars[0]!.points, 1000);
  assert.equal(assault.score.bars.at(-1)!.points, 2700);
  assert.equal(assault.score.bars.at(-1)!.cumulative_points, 60000);
  assert.equal(assault.score.total_hp_multiplier, 87400);
  assert.ok(assault.seasons.length >= 30);
  assert.equal(findAssaultBoss(assault, 30, 0).name, '창조주');
  assert.equal(findAssaultBoss(assault, 30, 0).hp, 248465059);
  assert.equal(assault.seasons.find((s) => s.season === 53)!.bosses.length, 4);
});

test('damage score fills bars in order and caps at 60,000', () => {
  const hp = 100_000_000;
  assert.equal(scoreAssaultDamage(0, hp, assault).score, 0);
  assert.equal(scoreAssaultDamage(hp, hp, assault).score, 60000);
  assert.equal(scoreAssaultDamage(hp * 2, hp, assault).score, 60000);

  const firstBar = scoreAssaultDamage((hp * assault.score.bars[0]!.hp_multiplier) / assault.score.total_hp_multiplier, hp, assault);
  assert.equal(firstBar.score, 1000);
  assert.equal(firstBar.barsCleared, 1);

  const half = scoreAssaultDamage(hp * 0.5, hp, assault);
  assert.equal(half.barsCleared, 20);
  assert.ok(half.score > 36000 && half.score < 38600, `half HP score ${half.score}`);
  assert.ok(half.partialBar > 0 && half.partialBar < 1);
});

test('rank thresholds use the trial mode 6,000 / 14,000 / 20,000 lines', () => {
  assert.equal(rankForScore(0, assault.score.thresholds), 'none');
  assert.equal(rankForScore(6000, assault.score.thresholds), 'B');
  assert.equal(rankForScore(14000, assault.score.thresholds), 'A');
  assert.equal(rankForScore(20000, assault.score.thresholds), 'S');
});

test('boss DEF hints come from Nanoka enemy records at level 70', () => {
  assert.equal(findBossDef(index, '쿠사리쿠')?.def, 952.8);
  assert.equal(findBossDef(index, '창조주')?.def, 476.4);
  assert.equal(findBossDef(index, '사냥꾼')?.def, 1588);
  assert.equal(findBossDef(index, '없는 보스'), null);
});

test('assault uses the boss DEF hint unless the user overrides it', () => {
  const auto = runAssaultEstimate(index, partyPreset(), {
    season: 30,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 100,
    rotationTime: 20,
  });
  assert.equal(auto.boss.def, 476.4);
  assert.equal(auto.boss.defSource, 'enemy_record');

  const manual = runAssaultEstimate(index, partyPreset(), {
    season: 30,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 100,
    rotationTime: 20,
    enemyDef: 952.8,
  });
  assert.equal(manual.boss.def, 952.8);
  assert.equal(manual.boss.defSource, 'user');
});

test('manual stats reproduce the public calculator damage exactly', () => {
  const output = runAssaultEstimate(index, partyPreset(), {
    season: 1,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 3850,
    rotationTime: 20,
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

  // The sheet's 강공 계산기 shows 4,194,126.657 for these inputs.
  assert.ok(
    Math.abs(output.damage.perRotation - 4194126.657) < 1,
    `per-rotation damage ${output.damage.perRotation} should match the sheet`,
  );
  assert.equal(output.damage.breakdown.defMultiplier.toFixed(4), '0.6014');
  assert.equal(output.damage.breakdown.stunMultiplier.toFixed(4), '2.1000');
  assert.equal(output.score.maxDamageScore, 60000);
});

test('preset mode produces a positive estimate and a bounded score', () => {
  const output = runAssaultEstimate(index, partyPreset(), {
    season: 1,
    bossIndex: 0,
    characterIndex: 0,
    skillCoefficient: 3850,
    rotationTime: 20,
    timeLimit: 180,
  });
  assert.ok(output.damage.perRotation > 0);
  assert.ok(output.damage.total > 0);
  assert.ok(output.score.totalScore >= 0 && output.score.totalScore <= 60000);
  assert.equal(output.input.manual, false);
});

test('invalid assault inputs are rejected', () => {
  assert.throws(
    () => runAssaultEstimate(index, partyPreset(), { season: 999, bossIndex: 0, characterIndex: 0, skillCoefficient: 100, rotationTime: 10 }),
    /Unknown Deadly Assault season/,
  );
  assert.throws(
    () => runAssaultEstimate(index, partyPreset(), { season: 1, bossIndex: 99, characterIndex: 0, skillCoefficient: 100, rotationTime: 10 }),
    /no boss/,
  );
  assert.throws(
    () => runAssaultEstimate(index, partyPreset(), { season: 1, bossIndex: 0, characterIndex: 0, skillCoefficient: 0, rotationTime: 10 }),
    /Skill coefficient/,
  );
});
