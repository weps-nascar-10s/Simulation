import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnginePassive } from '../src/data/enginePassive.ts';

const base = {
  engineId: 'zzz:engine:14102',
  displayName: 'Steel Cushion',
  sourceReference: 'https://example.test/14102',
};

test('an engine passive keeps its unconditional effect and drops the conditional part', () => {
  const passive = parseEnginePassive({
    ...base,
    talents: {
      '1': {
        name: 'Metal Cat Claws',
        desc: "Increases <color=#F0D12B>Physical DMG</color> by <color=#2BAD00>20%</color>. The equipper's DMG increases by <color=#2BAD00>25%</color> when hitting the enemy from behind.",
      },
      '5': {
        name: 'Metal Cat Claws',
        desc: "Increases <color=#F0D12B>Physical DMG</color> by <color=#2BAD00>40%</color>. The equipper's DMG increases by <color=#2BAD00>50%</color> when hitting the enemy from behind.",
      },
    },
  });
  assert.ok(passive);
  assert.equal(passive.name, 'Metal Cat Claws');
  assert.equal(passive.levels.length, 2);
  assert.equal(passive.levels[0]!.refinement, 1);
  assert.equal(passive.levels[0]!.effects.length, 1);
  assert.equal(passive.levels[0]!.effects[0]!.target_stat, 'dmgBonus');
  assert.equal(passive.levels[0]!.effects[0]!.target_element, 'physical');
  assert.equal(passive.levels[0]!.effects[0]!.magnitude, 0.2);
  assert.equal(passive.levels[1]!.effects[0]!.magnitude, 0.4);
});

test('two unconditional clauses produce two effects', () => {
  const passive = parseEnginePassive({
    ...base,
    talents: {
      '1': {
        name: 'Crimson Thirst',
        desc: "The equipper's CRIT Rate increases by 25%, and Electric DMG increases by 15%.",
      },
    },
  });
  assert.ok(passive);
  const effects = passive.levels[0]!.effects;
  assert.equal(effects.length, 2);
  assert.deepEqual(
    effects.map((e) => [e.target_stat, e.target_element, e.operation, e.magnitude]),
    [
      ['critRate', undefined, 'flat', 0.25],
      ['dmgBonus', 'electric', 'flat', 0.15],
    ],
  );
});

test('a conditional-only passive is kept as text but produces no automatic effect', () => {
  const passive = parseEnginePassive({
    ...base,
    engineId: 'zzz:engine:13001',
    talents: {
      '1': {
        name: 'Charge',
        desc: "Whenever a squad member launches a Chain Attack, the equipper gains 1 Charge stack, stacking up to 3 times. Upon activating their own Ultimate, the equipper consumes all Charge stacks, and each stack increases the skill's DMG by 15%.",
      },
    },
  });
  assert.ok(passive);
  assert.equal(passive.levels[0]!.effects.length, 0);
});

test('missing talent data produces no passive', () => {
  assert.equal(parseEnginePassive({ ...base, talents: {} }), null);
});
