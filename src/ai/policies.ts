import { availableActions, stepBattle } from '../combat/battle.ts';
import { calculateDamage } from '../combat/damage.ts';
import type { ActionDefinition, BattleState } from '../combat/types.ts';

/**
 * Policy interface. The combat engine never imports a policy; policies receive
 * a read-only state and return an action id. This keeps search algorithms and
 * future reinforcement learning outside the rules engine.
 */
export interface BattlePolicy {
  name: string;
  choose(state: BattleState, actions: ActionDefinition[]): string;
}

export class ScriptedPolicy implements BattlePolicy {
  name = 'scripted-rotation';
  private rotation: string[];
  private cursor = 0;

  constructor(rotation: string[] = ['basic', 'basic', 'exSpecial', 'basic']) {
    this.rotation = rotation;
  }

  choose(state: BattleState, actions: ActionDefinition[]): string {
    const usable = availableActions(state, actions);
    for (let i = 0; i < this.rotation.length; i++) {
      const candidate = this.rotation[(this.cursor + i) % this.rotation.length]!;
      if (usable.some((a) => a.id === candidate)) {
        this.cursor = (this.cursor + i + 1) % this.rotation.length;
        return candidate;
      }
    }
    return usable[0]?.id ?? 'basic';
  }
}

/** Greedy: maximise estimated damage per second of animation time. */
export class GreedyDamagePolicy implements BattlePolicy {
  name = 'greedy-dps';

  choose(state: BattleState, actions: ActionDefinition[]): string {
    const usable = availableActions(state, actions);
    if (usable.length === 0) return 'switch:0';
    let best = usable[0]!;
    let bestValue = -Infinity;
    const actor = state.combatants[state.activeIndex]!;
    for (const action of usable) {
      const estimate = calculateDamage({
        attackerIndex: actor.index,
        attackerElement: actor.element,
        level: 60,
        townStats: actor.townStats,
        activeEffects: actor.activeEffects,
        enemy: state.enemy,
        action,
        time: state.time,
        config: state.config,
      }).breakdown.total;
      const value = estimate / Math.max(action.durationSec, 0.1);
      if (value > bestValue) {
        bestValue = value;
        best = action;
      }
    }
    return best.id;
  }
}

export interface BeamSearchOptions {
  depth: number;
  width: number;
  includeSwitches?: boolean;
}

/**
 * Beam search over the action space. It uses whole-state clones, so it is
 * exact for the current rules but only practical for a short horizon.
 * Results are returned as the first action of the best sequence.
 */
export function beamSearch(state: BattleState, actions: ActionDefinition[], options: BeamSearchOptions): string {
  const includeSwitches = options.includeSwitches ?? true;
  const candidates = (s: BattleState): string[] => {
    const list = availableActions(s, actions).map((a) => a.id);
    if (includeSwitches) {
      for (let i = 0; i < s.combatants.length; i++) {
        if (i !== s.activeIndex) list.push(`switch:${i}`);
      }
    }
    return list.length > 0 ? list : ['basic'];
  };

  interface Node {
    state: BattleState;
    firstAction: string;
    score: number;
  }

  let beam: Node[] = [{ state, firstAction: '', score: 0 }];
  for (let depth = 0; depth < options.depth; depth++) {
    const next: Node[] = [];
    for (const node of beam) {
      if (node.state.status !== 'running') {
        next.push(node);
        continue;
      }
      for (const actionId of candidates(node.state)) {
        let child: BattleState;
        try {
          child = stepBattle(node.state, actionId, actions);
        } catch {
          continue;
        }
        const score = child.totalDamage + (child.status === 'won' ? child.enemy.maxHp * 2 : 0);
        next.push({ state: child, firstAction: node.firstAction || actionId, score });
      }
    }
    next.sort((a, b) => b.score - a.score);
    beam = next.slice(0, options.width);
    if (beam.length === 0) break;
  }
  return beam[0]?.firstAction || 'basic';
}

export class BeamSearchPolicy implements BattlePolicy {
  name: string;
  private options: BeamSearchOptions;

  constructor(options: BeamSearchOptions = { depth: 3, width: 4 }) {
    this.options = options;
    this.name = `beam-${options.depth}x${options.width}`;
  }

  choose(state: BattleState, actions: ActionDefinition[]): string {
    return beamSearch(state, actions, this.options);
  }
}
