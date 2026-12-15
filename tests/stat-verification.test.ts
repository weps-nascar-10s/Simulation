import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeCharacterBase } from '../src/calc/characterBase.ts';
import { loadDataset, indexDataset } from '../src/data/dataset.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);

/**
 * External verification targets. These numbers are published by independent
 * ZZZ databases and are not produced by this project:
 *  - HoneyHunterWorld Nekomata Lv.60: HP 7560, ATK 835.6, DEF 587.58
 *  - Prydwen Nekomata Lv.60 (with core): HP 7560, ATK 910, DEF 587,
 *    CRIT Rate 19.4%, CRIT DMG 50%, Impact 92, Anomaly Mastery 97,
 *    Anomaly Proficiency 96, PEN Ratio 0%, Energy Regen 1.2
 */
test('Nekomata Lv60, no ascension/core: base stats match published values', () => {
  const nekomata = index.charactersByGameId.get(1021);
  assert.ok(nekomata, 'Nekomata must be in the dataset');
  const result = computeCharacterBase(nekomata, { level: 60, ascension: 5, coreLevel: 0 });
  const s = result.stats;

  assert.ok(Math.abs(s.hp - 7560) <= 0.6, `HP ${s.hp} should be 7560`);
  assert.ok(Math.abs(s.atk - 835.6) <= 1, `ATK ${s.atk} should be 835.6`);
  assert.ok(Math.abs(s.def - 587.58) <= 1, `DEF ${s.def} should be 587.58`);
  assert.equal(s.impact, 92);
  assert.equal(s.anomalyMastery, 97);
  assert.equal(s.anomalyProficiency, 96);
  assert.equal(Math.round(s.critRate * 10000) / 10000, 0.05);
  assert.equal(s.critDmg, 0.5);
  assert.equal(s.penRatio, 0);
  assert.equal(s.energyRegen, 1.2);
});

test('Nekomata Lv60 with core F: CRIT Rate 19.4% and ATK 910', () => {
  const nekomata = index.charactersByGameId.get(1021)!;
  const result = computeCharacterBase(nekomata, { level: 60, ascension: 5, coreLevel: 6 });
  assert.ok(Math.abs(result.stats.atk - 910.6) <= 1, `ATK ${result.stats.atk} should be 910.6`);
  assert.ok(Math.abs(result.stats.critRate - 0.194) < 1e-9, `CRIT ${result.stats.critRate} should be 0.194`);
});

test('Nanoka breakthrough table agrees with the Enka promotion props for every character', () => {
  const mismatches: string[] = [];
  for (const character of dataset.characters) {
    for (const row of character.levelBreakthrough) {
      const promo = character.promotionProps[row.phase - 1];
      if (!promo) continue;
      if ((promo['11101'] ?? 0) !== row.hp || (promo['12101'] ?? 0) !== row.atk || (promo['13101'] ?? 0) !== row.def) {
        mismatches.push(`${character.names.en} phase ${row.phase}`);
      }
    }
  }
  assert.deepEqual(mismatches, []);
});

test('level and ascension bounds are enforced', () => {
  const nekomata = index.charactersByGameId.get(1021)!;
  assert.throws(() => computeCharacterBase(nekomata, { level: 60, ascension: 0, coreLevel: 0 }), /exceeds/);
  assert.throws(() => computeCharacterBase(nekomata, { level: 61, ascension: 5, coreLevel: 0 }), /range/);
  assert.throws(() => computeCharacterBase(nekomata, { level: 1, ascension: 5, coreLevel: 7 }), /range/);
});
