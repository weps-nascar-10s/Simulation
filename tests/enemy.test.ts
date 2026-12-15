import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { createBattleState, enemyFromRecord, stepBattle } from '../src/combat/battle.ts';
import { enemyStatAtLevel } from '../src/combat/enemy.ts';
import { FIXTURE_ACTIONS } from '../src/combat/actions.ts';
import { SYNTHETIC_DUMMY } from '../src/combat/fixtures.ts';
import type { ElementKey } from '../src/core/stats.ts';
import { partyPreset } from './fixtures.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);
const party = resolvePartySnapshot(index, partyPreset());
const tyr = dataset.enemies.find((e) => e.gameId === '10000')!;

test('enemy stats scale with the Nanoka level curve', () => {
  assert.equal(tyr.level, 1);
  assert.equal(enemyStatAtLevel(tyr.baseHp, tyr.curves.hp, 1), tyr.baseHp);
  const at60 = enemyFromRecord(tyr, 60);
  assert.equal(at60.level, 60);
  assert.equal(at60.hp, (tyr.baseHp * tyr.curves.hp.values[59]!) / tyr.curves.hp.ratio);
  assert.equal(at60.def, (tyr.baseDef * tyr.curves.defence.values[59]!) / tyr.curves.defence.ratio);
  assert.equal(at60.maxDaze, (tyr.baseDaze * tyr.curves.stun.values[59]!) / tyr.curves.stun.ratio);
  assert.throws(() => enemyFromRecord(tyr, 0), /out of range/);
  assert.throws(() => enemyFromRecord(tyr, 101), /out of range/);
});

test('a real enemy can start a battle with its scaled stats and resistance', () => {
  const profile = enemyFromRecord(tyr, 60);
  const state = createBattleState(party, profile);
  assert.equal(state.enemy.level, 60);
  assert.equal(state.enemy.maxHp, profile.hp);
  assert.equal(state.enemy.resistance.ice, -0.2);
});

test('elemental weakness and resistance change damage around the neutral value', () => {
  const hit = (resistance: Partial<Record<ElementKey, number>>): number => {
    const before = createBattleState(party, { ...SYNTHETIC_DUMMY, resistance });
    const after = stepBattle(before, 'basic', FIXTURE_ACTIONS);
    return before.enemy.hp - after.enemy.hp;
  };
  const neutral = hit({});
  const weak = hit({ physical: -0.2 });
  const resisted = hit({ physical: 0.2 });
  assert.ok(Math.abs(weak / neutral - 1.2) < 1e-9, `weakness should add 20%: ${weak} vs ${neutral}`);
  assert.ok(Math.abs(resisted / neutral - 0.8) < 1e-9, `resistance should remove 20%: ${resisted} vs ${neutral}`);
});
