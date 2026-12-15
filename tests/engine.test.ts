import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeEngineStats, defaultBreakthrough } from '../src/calc/engine.ts';
import { loadDataset } from '../src/data/dataset.ts';

const dataset = loadDataset();
const byName = (name: string) => {
  const engine = dataset.engines.find((e) => e.names.en === name);
  assert.ok(engine, `${name} must exist in the engine dataset`);
  return engine;
};

test('Steel Cushion at Lv.60: base ATK 684 and CRIT Rate 24% (published values)', () => {
  const engine = byName('Steel Cushion');
  const stats = computeEngineStats(engine, 60, undefined, dataset.engineScaling);
  assert.ok(Math.abs(stats.baseAtk - 684) < 0.1, `base ATK ${stats.baseAtk}`);
  assert.ok(Math.abs((stats.secondary.critRate ?? 0) - 0.24) < 1e-9);
  assert.equal(stats.approximate, false);
  assert.equal(stats.breakthrough, 5);
});

test('Street Superstar at Lv.60: base ATK 594 (Nanoka and Enka agree)', () => {
  const engine = byName('Street Superstar');
  const stats = computeEngineStats(engine, 60, undefined, dataset.engineScaling);
  assert.equal(stats.baseAtk, 594);
});

test('a low-level engine uses the level template, not a linear guess', () => {
  const engine = byName('Steel Cushion');
  const lv1 = computeEngineStats(engine, 1, 0, dataset.engineScaling);
  assert.equal(lv1.baseAtk, 53);
  const lv20 = computeEngineStats(engine, 20, 1, dataset.engineScaling);
  assert.ok(lv20.baseAtk > lv1.baseAtk && lv20.baseAtk < 684);
});

test('engine breakthrough defaults follow the level caps', () => {
  assert.equal(defaultBreakthrough(60), 5);
  assert.equal(defaultBreakthrough(50), 5);
  assert.equal(defaultBreakthrough(49), 4);
  assert.equal(defaultBreakthrough(1), 0);
});
