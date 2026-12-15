import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { createBattleState, runBattle } from '../src/combat/battle.ts';
import { FIXTURE_ACTIONS } from '../src/combat/actions.ts';
import { SYNTHETIC_DUMMY } from '../src/combat/fixtures.ts';
import { BeamSearchPolicy, GreedyDamagePolicy, ScriptedPolicy } from '../src/ai/policies.ts';
import { partyPreset } from './fixtures.ts';

const index = indexDataset(loadDataset());
const party = resolvePartySnapshot(index, partyPreset());
const actions = FIXTURE_ACTIONS;

test('greedy policy returns an action that is currently usable', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  const policy = new GreedyDamagePolicy();
  const id = policy.choose(state, actions);
  assert.ok(actions.some((a) => a.id === id));
});

test('beam search returns a legal first action', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  const policy = new BeamSearchPolicy({ depth: 2, width: 3 });
  const id = policy.choose(state, actions);
  assert.ok(id === 'basic' || id.startsWith('switch:') || actions.some((a) => a.id === id));
});

test('a scripted policy can drive a battle to a result', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY, { timeLimit: 20 });
  const policy = new ScriptedPolicy(['basic', 'exSpecial', 'basic']);
  const result = runBattle(state, (s) => policy.choose(s, actions), actions, 20);
  assert.notEqual(result.status, 'running');
  assert.ok(result.totalDamage > 0);
});

test('greedy performs at least as well as a plain basic-attack loop', () => {
  const greedy = runBattle(
    createBattleState(party, SYNTHETIC_DUMMY, { timeLimit: 30 }),
    (s) => new GreedyDamagePolicy().choose(s, actions),
    actions,
    30,
  );
  const basic = runBattle(
    createBattleState(party, SYNTHETIC_DUMMY, { timeLimit: 30 }),
    () => 'basic',
    actions,
    30,
  );
  assert.ok(greedy.totalDamage >= basic.totalDamage * 0.99, `greedy ${greedy.totalDamage} vs basic ${basic.totalDamage}`);
});
