import type { PartySnapshot } from '../calc/preset.ts';
import type { EnemyRecord } from '../domain/types.ts';
import { applyEffect, tickEffects, type EffectContext } from '../effects/engine.ts';
import type { EffectDefinition } from '../domain/types.ts';
import { calculateDamage } from './damage.ts';
import { enemyProfileFromRecord } from './enemy.ts';
import type {
  ActionDefinition,
  BattleLogEntry,
  BattleResult,
  BattleState,
  CombatConfig,
  Combatant,
  EnemyState,
} from './types.ts';
import { DEFAULT_COMBAT_CONFIG } from './types.ts';

/**
 * Turn/timeline simulation.
 *
 * Time advances by action duration. Effects expire on the shared timeline.
 * State is plain data so a search policy can clone and branch it.
 */

export interface EnemyProfile {
  id: string;
  name: string;
  level: number;
  hp: number;
  def: number;
  resistance?: EnemyState['resistance'];
  maxDaze?: number;
}

export function enemyFromRecord(record: EnemyRecord, level = record.level): EnemyProfile {
  return enemyProfileFromRecord(record, level);
}

const IN_COMBAT_TAGS = new Set(['in_combat']);

/** Unconditional W-Engine passives are active from battle start. */
function applyEnginePassives(party: PartySnapshot, combatants: Combatant[]): void {
  party.characters.forEach((character, ownerIndex) => {
    for (const definition of character.enginePassive?.effects ?? []) {
      const targets = definition.target === 'party' ? combatants : [combatants[ownerIndex]!];
      for (const target of targets) {
        target.activeEffects = applyEffect(target.activeEffects, definition, 0, {
          tags: IN_COMBAT_TAGS,
          ownerIndex,
          targetIndex: target.index,
        }).active;
      }
    }
  });
}

/** Always-on manual effects that target combat stats (DMG bonus, PEN, stun). */
function applyManualCombatEffects(party: PartySnapshot, combatants: Combatant[]): void {
  party.characters.forEach((character, ownerIndex) => {
    for (const definition of character.manualCombatEffects) {
      const targets = definition.target === 'party' ? combatants : [combatants[ownerIndex]!];
      for (const target of targets) {
        target.activeEffects = applyEffect(target.activeEffects, definition, 0, {
          tags: IN_COMBAT_TAGS,
          ownerIndex,
          targetIndex: target.index,
        }).active;
      }
    }
  });
}

export function createBattleState(
  party: PartySnapshot,
  enemy: EnemyProfile,
  options: { timeLimit?: number; config?: Partial<CombatConfig> } = {},
): BattleState {
  if (party.characters.length !== 3) throw new Error('Battle requires a party snapshot with 3 characters');
  if (enemy.hp <= 0) throw new Error(`Enemy ${enemy.id} has no HP value; refusing to invent one`);
  const config: CombatConfig = { ...DEFAULT_COMBAT_CONFIG, ...options.config };

  const combatants: Combatant[] = party.characters.map((c, index) => ({
    index,
    characterId: c.characterId,
    name: c.characterName,
    element: c.element,
    townStats: c.townStats,
    hp: c.townStats.hp,
    maxHp: c.townStats.hp,
    energy: Math.min(40, config.maxEnergy),
    maxEnergy: config.maxEnergy,
    energyRegen: c.townStats.energyRegen || 1.2,
    activeEffects: [],
    cooldowns: {},
  }));

  applyEnginePassives(party, combatants);
  applyManualCombatEffects(party, combatants);

  return {
    time: 0,
    timeLimit: options.timeLimit ?? 120,
    status: 'running',
    combatants,
    activeIndex: 0,
    enemy: {
      id: enemy.id,
      name: enemy.name,
      level: enemy.level,
      hp: enemy.hp,
      maxHp: enemy.hp,
      def: enemy.def,
      resistance: enemy.resistance ?? {},
      daze: 0,
      maxDaze: enemy.maxDaze ?? 100,
      stunnedUntil: 0,
      anomalyBuildup: {},
      anomalyThreshold: config.anomalyThreshold,
      anomalyCount: 0,
    },
    log: [{ time: 0, type: 'status', message: `Battle start: ${party.presetName}` }],
    totalDamage: 0,
    actionCount: 0,
    config,
  };
}

export function stateTags(state: BattleState, ownerIndex: number): Set<string> {
  const tags = new Set<string>();
  if (state.enemy.stunnedUntil > state.time) tags.add('enemy_stunned');
  tags.add('in_combat');
  if (state.combatants[ownerIndex]?.index === state.activeIndex) tags.add('active_character');
  return tags;
}

export function applyEffectToState(
  state: BattleState,
  ownerIndex: number,
  definition: EffectDefinition,
  extraTags: string[] = [],
): BattleState {
  const next = structuredClone(state);
  const context: EffectContext = {
    tags: new Set([...stateTags(next, ownerIndex), ...extraTags]),
    ownerIndex,
    targetIndex: definition.target === 'self' || definition.target === 'active' ? ownerIndex : undefined,
  };
  const result = applyEffect(next.combatants[ownerIndex]!.activeEffects, definition, next.time, context);
  next.combatants[ownerIndex]!.activeEffects = result.active;
  next.log.push({
    time: next.time,
    type: 'status',
    message: `${result.applied ? 'Applied' : 'Skipped'} effect ${definition.display_name} (${result.reason ?? 'ok'})`,
  });
  return next;
}

export function availableActions(state: BattleState, actions: ActionDefinition[]): ActionDefinition[] {
  if (state.status !== 'running') return [];
  const actor = state.combatants[state.activeIndex]!;
  if (actor.hp <= 0) return [];
  return actions.filter((a) => {
    const cd = actor.cooldowns[a.id] ?? 0;
    return cd <= state.time && actor.energy >= a.energyCost;
  });
}

function log(state: BattleState, entry: BattleLogEntry): void {
  state.log.push(entry);
}

export function stepBattle(state: BattleState, actionId: string, actions: ActionDefinition[]): BattleState {
  if (state.status !== 'running') return state;
  const next = structuredClone(state);

  if (actionId.startsWith('switch:')) {
    const target = Number(actionId.slice('switch:'.length));
    if (!Number.isInteger(target) || target < 0 || target >= next.combatants.length) {
      throw new Error(`Invalid switch target: ${actionId}`);
    }
    next.time += 0.5;
    next.activeIndex = target;
    next.actionCount += 1;
    log(next, { time: next.time, type: 'action', message: `Switch to ${next.combatants[target]!.name}` });
    finishIfNeeded(next);
    return next;
  }

  const action = actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`Unknown action: ${actionId}`);
  const actor = next.combatants[next.activeIndex]!;
  if ((actor.cooldowns[action.id] ?? 0) > next.time) throw new Error(`${action.name} is on cooldown`);
  if (actor.energy < action.energyCost) throw new Error(`${action.name} needs ${action.energyCost} energy`);

  next.time += action.durationSec;
  next.actionCount += 1;

  const damage = calculateDamage({
    attackerIndex: actor.index,
    attackerElement: actor.element,
    level: 60,
    townStats: actor.townStats,
    activeEffects: actor.activeEffects,
    enemy: next.enemy,
    action,
    time: next.time,
    config: next.config,
  });

  const damageTotal = damage.breakdown.total + damage.anomalyDamage;
  next.enemy.hp = Math.max(0, next.enemy.hp - damageTotal);
  next.totalDamage += damageTotal;

  log(next, {
    time: next.time,
    type: 'damage',
    message: `${actor.name}: ${action.name} dealt ${Math.round(damage.breakdown.total)} damage`,
    actorIndex: actor.index,
    value: Math.round(damage.breakdown.total),
    element: damage.breakdown.element,
  });
  if (damage.anomalyTriggered) {
    next.enemy.anomalyCount += 1;
    log(next, {
      time: next.time,
      type: 'anomaly',
      message: `Anomaly triggered: ${Math.round(damage.anomalyDamage)} bonus damage`,
      value: Math.round(damage.anomalyDamage),
      element: damage.breakdown.element,
    });
  }

  if (action.anomalyBuildup > 0) {
    next.enemy.anomalyBuildup[damage.breakdown.element] = damage.newBuildup;
  }
  next.enemy.daze += action.daze;
  if (next.enemy.daze >= next.enemy.maxDaze) {
    next.enemy.daze = 0;
    next.enemy.stunnedUntil = next.time + next.config.stunDurationSec;
    log(next, { time: next.time, type: 'stun', message: `${next.enemy.name} is stunned` });
  }

  actor.energy = Math.max(0, actor.energy - action.energyCost);
  for (const c of next.combatants) {
    const regen = c.energyRegen * next.config.energyPerRegenPerSec * action.durationSec;
    c.energy = Math.min(c.maxEnergy, c.energy + regen);
    if (c.index === actor.index) c.energy = Math.min(c.maxEnergy, c.energy + action.energyGain);
  }
  if (action.cooldownSec > 0) actor.cooldowns[action.id] = next.time + action.cooldownSec;

  for (const c of next.combatants) c.activeEffects = tickEffects(c.activeEffects, next.time);

  finishIfNeeded(next);
  return next;
}

function finishIfNeeded(state: BattleState): void {
  // A kill after the limit is a timeout. A kill exactly at the limit is a win.
  if (state.time > state.timeLimit) {
    state.status = 'timeout';
    log(state, { time: state.time, type: 'status', message: 'Time limit passed before the kill' });
    return;
  }
  if (state.enemy.hp <= 0) {
    state.status = 'won';
    log(state, { time: state.time, type: 'status', message: 'Enemy defeated' });
    return;
  }
  if (state.time >= state.timeLimit) {
    state.status = 'timeout';
    log(state, { time: state.time, type: 'status', message: 'Time limit reached' });
  }
}

export function battleResult(state: BattleState): BattleResult {
  return {
    status: state.status,
    time: state.time,
    timeLimit: state.timeLimit,
    totalDamage: state.totalDamage,
    enemyHpRemaining: state.enemy.hp,
    actions: state.actionCount,
    log: state.log,
    model: 'damage-v0',
  };
}

export function runBattle(
  state: BattleState,
  chooseAction: (state: BattleState) => string,
  actions: ActionDefinition[],
  maxActions = 200,
): BattleState {
  let current = state;
  let steps = 0;
  while (current.status === 'running' && steps < maxActions) {
    const actionId = chooseAction(current);
    current = stepBattle(current, actionId, actions);
    steps += 1;
  }
  return current;
}
