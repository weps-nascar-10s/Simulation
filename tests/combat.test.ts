import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { applyEffectToState, battleResult, createBattleState, stepBattle, type EnemyProfile } from '../src/combat/battle.ts';
import { FIXTURE_ACTIONS } from '../src/combat/actions.ts';
import { SYNTHETIC_DUMMY } from '../src/combat/fixtures.ts';
import { scoreBattle, DAMAGE_SCORE_RULE, TIME_SCORE_RULE } from '../src/score/model.ts';
import type { EffectDefinition } from '../src/domain/types.ts';
import { partyPreset } from './fixtures.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);
const party = resolvePartySnapshot(index, partyPreset());

test('battle state starts with three combatants and a live enemy', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  assert.equal(state.combatants.length, 3);
  assert.equal(state.enemy.hp, SYNTHETIC_DUMMY.hp);
  assert.equal(state.status, 'running');
});

test('combatants keep their character element and attacks use it', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  assert.deepEqual(state.combatants.map((c) => c.element), party.characters.map((c) => c.element));

  const electricIndex = party.characters.findIndex((c) => c.element === 'electric');
  assert.ok(electricIndex >= 0, 'test party should contain an electric character');

  const hit = (enemy: typeof SYNTHETIC_DUMMY): number => {
    let battle = createBattleState(party, enemy);
    battle = stepBattle(battle, `switch:${electricIndex}`, FIXTURE_ACTIONS);
    const before = battle.enemy.hp;
    battle = stepBattle(battle, 'basic', FIXTURE_ACTIONS);
    return before - battle.enemy.hp;
  };

  const plain = hit({ ...SYNTHETIC_DUMMY, resistance: {} });
  const resisted = hit({ ...SYNTHETIC_DUMMY, resistance: { electric: 0.5 } });
  assert.ok(Math.abs(resisted / plain - 0.5) < 1e-9, `electric resistance must halve damage: ${resisted} vs ${plain}`);
});

test('mixed elements keep separate anomaly gauges', () => {
  const physicalIndex = party.characters.findIndex((c) => c.element === 'physical');
  const electricIndex = party.characters.findIndex((c) => c.element === 'electric');
  const etherIndex = party.characters.findIndex((c) => c.element === 'ether');
  assert.ok(physicalIndex >= 0 && electricIndex >= 0 && etherIndex >= 0);
  const basicBuildup = FIXTURE_ACTIONS.find((a) => a.id === 'basic')!.anomalyBuildup;

  let state = createBattleState(party, SYNTHETIC_DUMMY);
  state = stepBattle(state, `switch:${physicalIndex}`, FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  state = stepBattle(state, `switch:${electricIndex}`, FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  state = stepBattle(state, `switch:${etherIndex}`, FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);

  assert.equal(state.enemy.anomalyBuildup.physical, basicBuildup);
  assert.equal(state.enemy.anomalyBuildup.electric, basicBuildup);
  assert.equal(state.enemy.anomalyBuildup.ether, basicBuildup);
  assert.equal(state.enemy.anomalyCount, 0);
});

test('an anomaly resets only its own element gauge', () => {
  const physicalIndex = party.characters.findIndex((c) => c.element === 'physical');
  const electricIndex = party.characters.findIndex((c) => c.element === 'electric');
  assert.ok(physicalIndex >= 0 && electricIndex >= 0);
  const basicBuildup = FIXTURE_ACTIONS.find((a) => a.id === 'basic')!.anomalyBuildup;

  let state = createBattleState(party, SYNTHETIC_DUMMY, { config: { anomalyThreshold: 50 } });
  state = stepBattle(state, `switch:${electricIndex}`, FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.equal(state.enemy.anomalyBuildup.electric, basicBuildup);

  state = stepBattle(state, `switch:${physicalIndex}`, FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.equal(state.enemy.anomalyBuildup.physical, basicBuildup);

  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.equal(state.enemy.anomalyBuildup.physical, 0);
  assert.equal(state.enemy.anomalyBuildup.electric, basicBuildup);
  assert.equal(state.enemy.anomalyCount, 1);
  assert.equal(state.log.find((e) => e.type === 'anomaly')?.element, 'physical');
});

test('anomaly damage uses the triggering element resistance', () => {
  const anomalyHit = (enemy: EnemyProfile): number => {
    let state = createBattleState(party, enemy, { config: { anomalyThreshold: 50 } });
    state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
    state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
    const entry = state.log.find((e) => e.type === 'anomaly');
    assert.ok(entry, 'anomaly should trigger');
    assert.equal(entry.element, 'physical');
    return entry.value ?? 0;
  };

  const neutral = anomalyHit(SYNTHETIC_DUMMY);
  const resisted = anomalyHit({ ...SYNTHETIC_DUMMY, resistance: { physical: 0.5 } });
  assert.ok(neutral > 0 && resisted > 0);
  assert.ok(Math.abs(resisted / neutral - 0.5) < 0.01);
});

test('an unknown element is not converted to physical', () => {
  const unknownParty = {
    ...party,
    characters: party.characters.map((c, i) => (i === 0 ? { ...c, element: 'unknown' as const } : c)),
  };
  const enemy = { ...SYNTHETIC_DUMMY, resistance: { physical: 0.5 } };
  const unknownHit = stepBattle(createBattleState(unknownParty, enemy), 'basic', FIXTURE_ACTIONS);
  const physicalHit = stepBattle(createBattleState(party, enemy), 'basic', FIXTURE_ACTIONS);
  const unknownDamage = SYNTHETIC_DUMMY.hp - unknownHit.enemy.hp;
  const physicalDamage = SYNTHETIC_DUMMY.hp - physicalHit.enemy.hp;

  assert.equal(unknownHit.log.find((e) => e.type === 'damage')?.element, 'unknown');
  assert.ok(
    Math.abs(unknownDamage / physicalDamage - 2) < 1e-9,
    `physical resistance must not apply to unknown: ${unknownDamage} vs ${physicalDamage}`,
  );
});

test('a basic attack advances time, damages the enemy and generates energy', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  const before = state.combatants[0]!.energy;
  const next = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.ok(next.time >= 1.2);
  assert.ok(next.enemy.hp < SYNTHETIC_DUMMY.hp);
  assert.ok(next.totalDamage > 0);
  assert.ok(next.combatants[0]!.energy > before);
  assert.equal(state.totalDamage, 0, 'step must not mutate the input state');
});

test('actions that need more energy than available are rejected', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  state.combatants[0]!.energy = 10;
  assert.throws(() => stepBattle(state, 'exSpecial', FIXTURE_ACTIONS), /energy/);
});

test('daze fills and stuns the enemy', () => {
  let state = createBattleState(party, SYNTHETIC_DUMMY);
  for (let i = 0; i < 10; i++) state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.ok(state.enemy.stunnedUntil > state.time, 'enemy should be stunned');
  assert.equal(state.enemy.daze, 0);
});

test('an equipped engine passive changes combat damage', () => {
  const engine = dataset.engines.find((e) => e.names.en === 'Steel Cushion')!;
  const engineParty = resolvePartySnapshot(
    index,
    partyPreset([{ engineId: engine.id, engineRefinement: 1 }]),
  );
  const withPassive = createBattleState(engineParty, SYNTHETIC_DUMMY);
  assert.equal(withPassive.combatants[0]!.activeEffects.length, 1);

  const withoutPassive = structuredClone(withPassive);
  withoutPassive.combatants[0]!.activeEffects = [];
  const buffed = stepBattle(withPassive, 'basic', FIXTURE_ACTIONS);
  const plain = stepBattle(withoutPassive, 'basic', FIXTURE_ACTIONS);
  assert.ok(
    Math.abs(buffed.totalDamage / plain.totalDamage - 1.2) < 1e-9,
    `physical DMG passive should add 20%: ${buffed.totalDamage} vs ${plain.totalDamage}`,
  );

  // The same passive must not boost an electric character.
  const electricParty = resolvePartySnapshot(
    index,
    partyPreset([{ characterId: 'zzz:character:1011', engineId: engine.id, engineRefinement: 1 }]),
  );
  const electricWith = createBattleState(electricParty, SYNTHETIC_DUMMY);
  const electricWithout = structuredClone(electricWith);
  electricWithout.combatants[0]!.activeEffects = [];
  const electricBuffed = stepBattle(electricWith, 'basic', FIXTURE_ACTIONS);
  const electricPlain = stepBattle(electricWithout, 'basic', FIXTURE_ACTIONS);
  assert.ok(
    Math.abs(electricBuffed.totalDamage / electricPlain.totalDamage - 1) < 1e-9,
    `physical DMG passive must not boost electric damage: ${electricBuffed.totalDamage} vs ${electricPlain.totalDamage}`,
  );
});

test('a buff applied before the attack increases the damage dealt', () => {
  const plain = stepBattle(createBattleState(party, SYNTHETIC_DUMMY), 'basic', FIXTURE_ACTIONS);
  const buff: EffectDefinition = {
    effect_id: 'test.flat.atk',
    display_name: 'Test Flat ATK',
    source_type: 'manual',
    source_id: 'test',
    effect_type: 'buff',
    target_stat: 'atk',
    magnitude: 500,
    operation: 'flat',
    target: 'self',
    trigger: 'always',
    condition: null,
    duration_sec: 30,
    max_stacks: 1,
    stack_rule: 'refresh',
    refresh_rule: 'refresh',
    priority: 1,
    source_reference: 'test',
    verification_status: 'unverified',
  };
  const buffedState = applyEffectToState(createBattleState(party, SYNTHETIC_DUMMY), 0, buff);
  const buffed = stepBattle(buffedState, 'basic', FIXTURE_ACTIONS);
  assert.ok(buffed.totalDamage > plain.totalDamage);
});

test('defeating the enemy ends the battle and produces a score within bounds', () => {
  let state = createBattleState(party, { ...SYNTHETIC_DUMMY, hp: 100 });
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.equal(state.status, 'won');
  const result = {
    status: state.status,
    time: state.time,
    timeLimit: state.timeLimit,
    totalDamage: state.totalDamage,
    enemyHpRemaining: state.enemy.hp,
    actions: state.actionCount,
    log: state.log,
    model: 'damage-v0' as const,
  };
  const score = scoreBattle(result, DAMAGE_SCORE_RULE);
  assert.ok(score.score >= 0 && score.score <= DAMAGE_SCORE_RULE.maxScore);
  assert.equal(score.verified, false, 'placeholder rules must stay unverified');
});

test('time score uses the remaining time, not the elapsed time', () => {
  const result = {
    status: 'won' as const,
    time: 10,
    timeLimit: 30,
    totalDamage: 0,
    enemyHpRemaining: 0,
    actions: 5,
    log: [],
    model: 'damage-v0' as const,
  };
  const score = scoreBattle(result, TIME_SCORE_RULE);
  assert.equal(score.breakdown.find((b) => b.label === 'time_remaining_bonus')?.value, 2000);
  assert.equal(score.breakdown.find((b) => b.label === 'time_used')?.value, 10);

  const timeout = scoreBattle({ ...result, status: 'timeout', time: 30 }, TIME_SCORE_RULE);
  assert.equal(timeout.breakdown.some((b) => b.label === 'time_remaining_bonus'), false);
});

test('a clear at exactly the time limit wins with no remaining-time bonus', () => {
  const duration = FIXTURE_ACTIONS[0]!.durationSec;
  const state = stepBattle(
    createBattleState(party, { ...SYNTHETIC_DUMMY, hp: 100 }, { timeLimit: duration }),
    'basic',
    FIXTURE_ACTIONS,
  );
  assert.equal(state.time, duration);
  assert.equal(state.status, 'won');

  const score = scoreBattle(battleResult(state), TIME_SCORE_RULE);
  assert.equal(score.breakdown.find((b) => b.label === 'clear')?.value, 15000);
  assert.equal(score.breakdown.find((b) => b.label === 'time_remaining_bonus')?.value, 0);
});

test('reaching the time limit without a kill is a timeout', () => {
  const state = stepBattle(
    createBattleState(party, SYNTHETIC_DUMMY, { timeLimit: FIXTURE_ACTIONS[0]!.durationSec }),
    'basic',
    FIXTURE_ACTIONS,
  );
  assert.equal(state.time, FIXTURE_ACTIONS[0]!.durationSec);
  assert.equal(state.status, 'timeout');
});

test('a killing blow after the time limit is a timeout, not a clear', () => {
  const state = stepBattle(
    createBattleState(party, { ...SYNTHETIC_DUMMY, hp: 100 }, { timeLimit: 1 }),
    'basic',
    FIXTURE_ACTIONS,
  );
  assert.ok(state.time > state.timeLimit);
  assert.equal(state.enemy.hp, 0);
  assert.equal(state.status, 'timeout');

  const score = scoreBattle(battleResult(state), TIME_SCORE_RULE);
  assert.equal(score.breakdown.find((b) => b.label === 'clear')?.value, 0);
  assert.equal(score.breakdown.some((b) => b.label === 'time_remaining_bonus'), false);
});

test('the time limit ends a battle that never kills the enemy', () => {
  let state = createBattleState(party, SYNTHETIC_DUMMY, { timeLimit: 2 });
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  state = stepBattle(state, 'basic', FIXTURE_ACTIONS);
  assert.equal(state.status, 'timeout');
});

test('switching the active character is a valid timeline action', () => {
  const state = createBattleState(party, SYNTHETIC_DUMMY);
  const next = stepBattle(state, 'switch:2', FIXTURE_ACTIONS);
  assert.equal(next.activeIndex, 2);
  assert.ok(next.time >= 0.5);
});

test('always-on manual combat effects apply at battle start', () => {
  const buff: EffectDefinition = {
    effect_id: 'test.manual.dmgBonus',
    display_name: 'Test Manual DMG Bonus',
    source_type: 'manual',
    source_id: 'test',
    effect_type: 'buff',
    target_stat: 'dmgBonus',
    magnitude: 0.5,
    operation: 'flat',
    target: 'self',
    trigger: 'always',
    condition: null,
    duration_sec: null,
    max_stacks: 1,
    stack_rule: 'none',
    refresh_rule: 'none',
    priority: 1,
    source_reference: 'test',
    verification_status: 'estimated',
  };
  const buffedParty = resolvePartySnapshot(index, partyPreset([{ manualEffects: [buff] }]));
  const buffedState = createBattleState(buffedParty, SYNTHETIC_DUMMY);
  const plainState = structuredClone(buffedState);
  plainState.combatants[0]!.activeEffects = [];

  const buffed = stepBattle(buffedState, 'basic', FIXTURE_ACTIONS);
  const plain = stepBattle(plainState, 'basic', FIXTURE_ACTIONS);
  assert.ok(
    Math.abs(buffed.totalDamage / plain.totalDamage - 1.5) < 1e-9,
    `manual DMG bonus should add 50%: ${buffed.totalDamage} vs ${plain.totalDamage}`,
  );
});
