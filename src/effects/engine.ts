import type { EffectDefinition, EffectTarget } from '../domain/types.ts';
import type { ElementKey, StatKey, StatBlock } from '../core/stats.ts';
import { aggregateStats } from '../calc/aggregate.ts';
import type { StatModifier } from '../calc/modifiers.ts';

/**
 * Structured effect runtime.
 *
 * Effects are data. The runtime only understands: trigger, condition tag,
 * duration, stacks and target scope. Complex agent mechanics that cannot be
 * expressed as data belong in a dedicated module that emits the same effect
 * records (see docs/EFFECT_SYSTEM.md).
 */

export interface ActiveEffect {
  definition: EffectDefinition;
  stacks: number;
  appliedAt: number;
  expiresAt: number | null;
  targetIndexes: number[];
}

export interface EffectContext {
  /** Context tags such as "enemy_stunned", "behind", "same_faction", "ex_special". */
  tags: ReadonlySet<string>;
  /** Party index that owns the effect. */
  ownerIndex: number;
  targetIndex?: number;
}

export function conditionMet(definition: EffectDefinition, context: EffectContext): boolean {
  if (!definition.condition) return true;
  return context.tags.has(definition.condition);
}

export function applyEffect(
  active: ActiveEffect[],
  definition: EffectDefinition,
  now: number,
  context: EffectContext,
): { active: ActiveEffect[]; applied: boolean; reason?: string } {
  if (!conditionMet(definition, context)) return { active, applied: false, reason: 'condition_not_met' };

  const indexes = definition.target === 'party' ? [] : [context.targetIndex ?? context.ownerIndex];

  const existingIndex = active.findIndex(
    (a) => a.definition.effect_id === definition.effect_id && sameTargets(a.targetIndexes, indexes),
  );

  if (existingIndex >= 0) {
    const existing = active[existingIndex]!;
    if (definition.stack_rule === 'stack') {
      if (existing.stacks >= definition.max_stacks) {
        return { active, applied: false, reason: 'max_stacks' };
      }
      const updated = [...active];
      updated[existingIndex] = {
        ...existing,
        stacks: existing.stacks + 1,
        expiresAt: definition.duration_sec === null ? null : now + definition.duration_sec,
      };
      return { active: updated, applied: true };
    }
    if (definition.refresh_rule === 'refresh' && definition.duration_sec !== null) {
      const updated = [...active];
      updated[existingIndex] = { ...existing, expiresAt: now + definition.duration_sec };
      return { active: updated, applied: true };
    }
    return { active, applied: false, reason: 'already_active' };
  }

  return {
    active: [
      ...active,
      {
        definition,
        stacks: 1,
        appliedAt: now,
        expiresAt: definition.duration_sec === null ? null : now + definition.duration_sec,
        targetIndexes: indexes,
      },
    ],
    applied: true,
  };
}

export function tickEffects(active: ActiveEffect[], now: number): ActiveEffect[] {
  return active.filter((a) => a.expiresAt === null || a.expiresAt > now);
}

export function activeFor(active: ActiveEffect[], index: number, now: number): ActiveEffect[] {
  return active.filter(
    (a) => (a.expiresAt === null || a.expiresAt > now) && (a.targetIndexes.length === 0 || a.targetIndexes.includes(index)),
  );
}

const STAT_TARGETS: ReadonlySet<string> = new Set<StatKey>([
  'hp',
  'atk',
  'def',
  'impact',
  'critRate',
  'critDmg',
  'anomalyMastery',
  'anomalyProficiency',
  'penRatio',
  'penFlat',
  'energyRegen',
]);

export interface ActiveEffectModifiers {
  statModifiers: StatModifier[];
  dmgBonus: number;
  elementDmgBonus: Partial<Record<ElementKey, number>>;
  anomalyDmgBonus: number;
  resPen: number;
  defIgnore: number;
  stunDmgBonus: number;
  unknownTargets: string[];
}

export function gatherModifiers(active: ActiveEffect[], index: number, now: number, tags?: ReadonlySet<string>): ActiveEffectModifiers {
  const out: ActiveEffectModifiers = {
    statModifiers: [],
    dmgBonus: 0,
    elementDmgBonus: {},
    anomalyDmgBonus: 0,
    resPen: 0,
    defIgnore: 0,
    stunDmgBonus: 0,
    unknownTargets: [],
  };
  for (const effect of activeFor(active, index, now)) {
    const def = effect.definition;
    if (def.condition && !(tags?.has(def.condition))) continue;
    const magnitude = def.magnitude * effect.stacks;
    if (STAT_TARGETS.has(def.target_stat)) {
      out.statModifiers.push({
        stat: def.target_stat as StatKey,
        operation: def.operation === 'percent' ? 'percent' : 'flat',
        value: magnitude,
        source: { kind: 'combat', id: def.effect_id, label: def.display_name },
      });
    } else if (def.target_stat === 'dmgBonus') {
      if (def.target_element) {
        out.elementDmgBonus[def.target_element] = (out.elementDmgBonus[def.target_element] ?? 0) + magnitude;
      } else {
        out.dmgBonus += magnitude;
      }
    } else if (def.target_stat === 'anomalyDmgBonus') {
      out.anomalyDmgBonus += magnitude;
    } else if (def.target_stat === 'resPen') {
      out.resPen += magnitude;
    } else if (def.target_stat === 'defIgnore') {
      out.defIgnore += magnitude;
    } else if (def.target_stat === 'stunDmgBonus') {
      out.stunDmgBonus += magnitude;
    } else {
      out.unknownTargets.push(def.target_stat);
    }
  }
  return out;
}

/** Recomputed combat stats: frozen town stats plus active effect modifiers. */
export function combatStats(town: StatBlock, active: ActiveEffect[], index: number, now: number, tags?: ReadonlySet<string>): StatBlock {
  const mods = gatherModifiers(active, index, now, tags).statModifiers;
  return aggregateStats(town, mods).stats;
}

function sameTargets(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

export function effectScope(def: EffectDefinition): EffectTarget {
  return def.target;
}
