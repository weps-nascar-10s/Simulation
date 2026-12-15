import type { ActionDefinition } from './types.ts';

/**
 * Action catalog used by the simulation engine.
 *
 * These multipliers, durations, energy values and daze values are FIXTURES.
 * They do not come from the game data yet: per-level skill multipliers are not
 * present in the collected datasets, so the engine must not pretend they are
 * accurate. The fixture keeps the engine testable; the schema is the same as
 * the real one, so replacing the numbers does not change the engine.
 */
export const FIXTURE_ACTIONS: ActionDefinition[] = [
  {
    id: 'basic',
    name: 'Basic Attack',
    slot: 'basic',
    type: 'basic',
    element: 'physical',
    durationSec: 1.2,
    cooldownSec: 0,
    energyCost: 0,
    energyGain: 8,
    atkMultiplier: 1.2,
    hits: 3,
    daze: 10,
    anomalyBuildup: 40,
    notes: 'fixture values',
  },
  {
    id: 'dodgeCounter',
    name: 'Dodge Counter',
    slot: 'dodge',
    type: 'dodgeCounter',
    element: 'physical',
    durationSec: 1.5,
    cooldownSec: 2,
    energyCost: 0,
    energyGain: 6,
    atkMultiplier: 1.8,
    hits: 1,
    daze: 20,
    anomalyBuildup: 60,
    notes: 'fixture values',
  },
  {
    id: 'exSpecial',
    name: 'EX Special Attack',
    slot: 'special',
    type: 'exSpecial',
    element: 'physical',
    durationSec: 2.2,
    cooldownSec: 0,
    energyCost: 40,
    energyGain: 0,
    atkMultiplier: 3.2,
    hits: 1,
    daze: 40,
    anomalyBuildup: 120,
    notes: 'fixture values',
  },
  {
    id: 'chain',
    name: 'Chain Attack',
    slot: 'chain',
    type: 'chain',
    element: 'physical',
    durationSec: 2.5,
    cooldownSec: 5,
    energyCost: 0,
    energyGain: 0,
    atkMultiplier: 3.5,
    hits: 1,
    daze: 50,
    anomalyBuildup: 80,
    notes: 'fixture values',
  },
  {
    id: 'ultimate',
    name: 'Ultimate',
    slot: 'ultimate',
    type: 'ultimate',
    element: 'physical',
    durationSec: 3.5,
    cooldownSec: 30,
    energyCost: 0,
    energyGain: 0,
    atkMultiplier: 6,
    hits: 1,
    daze: 60,
    anomalyBuildup: 100,
    notes: 'fixture values; decibel system not modeled',
  },
  {
    id: 'assist',
    name: 'Quick Assist',
    slot: 'assist',
    type: 'assist',
    element: 'physical',
    durationSec: 1.8,
    cooldownSec: 3,
    energyCost: 0,
    energyGain: 5,
    atkMultiplier: 2,
    hits: 1,
    daze: 25,
    anomalyBuildup: 50,
    notes: 'fixture values',
  },
];

export function actionsForElement(element: ActionDefinition['element']): ActionDefinition[] {
  return FIXTURE_ACTIONS.map((a) => ({ ...a, element }));
}
