import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEffect, combatStats, gatherModifiers, tickEffects, type EffectContext } from '../src/effects/engine.ts';
import type { EffectDefinition } from '../src/domain/types.ts';
import { emptyStats } from '../src/core/stats.ts';

function buff(overrides: Partial<EffectDefinition> = {}): EffectDefinition {
  return {
    effect_id: 'test.atk.buff',
    display_name: 'Test ATK Buff',
    source_type: 'manual',
    source_id: 'test',
    effect_type: 'buff',
    target_stat: 'atk',
    magnitude: 0.25,
    operation: 'percent',
    target: 'self',
    trigger: 'always',
    condition: null,
    duration_sec: 10,
    max_stacks: 1,
    stack_rule: 'refresh',
    refresh_rule: 'refresh',
    priority: 1,
    source_reference: 'test',
    verification_status: 'unverified',
    ...overrides,
  };
}

const context: EffectContext = { tags: new Set(['in_combat']), ownerIndex: 0, targetIndex: 0 };

test('a conditional effect does not apply when its condition tag is missing', () => {
  const result = applyEffect([], buff({ condition: 'enemy_stunned' }), 0, context);
  assert.equal(result.applied, false);
  assert.equal(result.reason, 'condition_not_met');
});

test('a stacking effect respects max_stacks', () => {
  const def = buff({ stack_rule: 'stack', max_stacks: 2 });
  let active = applyEffect([], def, 0, context).active;
  active = applyEffect(active, def, 1, context).active;
  const third = applyEffect(active, def, 2, context);
  assert.equal(third.applied, false);
  assert.equal(third.active[0]?.stacks, 2);
});

test('effects expire on the shared timeline', () => {
  const active = applyEffect([], buff({ duration_sec: 5 }), 0, context).active;
  assert.equal(tickEffects(active, 4.9).length, 1);
  assert.equal(tickEffects(active, 5).length, 0);
});

test('an active ATK% buff raises combat ATK from the frozen town base', () => {
  const town = emptyStats();
  town.atk = 1000;
  const active = applyEffect([], buff(), 0, context).active;
  const stats = combatStats(town, active, 0, 5);
  assert.ok(Math.abs(stats.atk - 1250) < 1e-9, `ATK ${stats.atk}`);
});

test('non-stat effect targets are reported, not silently dropped', () => {
  const active = applyEffect([], buff({ target_stat: 'dmgBonus', magnitude: 0.2 }), 0, context).active;
  const gathered = gatherModifiers(active, 0, 1);
  assert.equal(gathered.dmgBonus, 0.2);
  assert.equal(gathered.statModifiers.length, 0);
});
