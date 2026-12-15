import { readFileSync } from 'node:fs';
import type { DatasetIndex } from '../data/dataset.ts';
import type { PartyPreset } from '../domain/types.ts';
import type { ActiveEffect } from '../effects/engine.ts';
import type { EffectDefinition } from '../domain/types.ts';
import { getPartyMembers, evaluatePartyAbilities } from './party.ts';

const STAT_TARGETS = new Set(['critRate', 'critDmg', 'atk']);
const ELEMENTS = ['fire', 'ice', 'electric', 'ether', 'physical', 'wind', 'lumina'] as const;

function structuredRaw(gameId: number): string | null {
  try {
    const rows = JSON.parse(readFileSync('data/normalized/additional-abilities-structured.json', 'utf8')) as Array<{
      gameId: string;
      effect?: { raw?: string };
    }>;
    const row = rows.find((entry) => Number(entry.gameId) === gameId);
    return row?.effect?.raw ?? null;
  } catch {
    return null;
  }
}

function elementIn(clause: string): (typeof ELEMENTS)[number] | null {
  const text = clause.toLowerCase();
  for (const element of ELEMENTS) {
    if (new RegExp(`\\b${element}\\b`).test(text)) return element;
  }
  return null;
}

function inferTarget(clause: string): { target: 'critRate' | 'critDmg' | 'atk' | 'dmgBonus' | 'defIgnore' | 'stunDmgBonus' | 'resPen' | 'anomalyDmgBonus' | null; element: (typeof ELEMENTS)[number] | null } {
  const text = clause.toLowerCase();
  if (/stun.*dmg|dmg.*stun|stunned/.test(text) && /dmg|damage/.test(text)) return { target: 'stunDmgBonus', element: null };
  if (/ignore.*def|def.*ignore/.test(text)) return { target: 'defIgnore', element: null };
  if (/ignore.*res|res.*ignore/.test(text)) return { target: 'resPen', element: elementIn(clause) };
  if (/crit(?:ical)?\s*rate/.test(text)) return { target: 'critRate', element: null };
  if (/crit(?:ical)?\s*dmg|crit(?:ical)?\s*damage/.test(text)) return { target: 'critDmg', element: null };
  if (/anomaly dmg|disorder dmg|corruption dmg/.test(text)) return { target: 'anomalyDmgBonus', element: elementIn(clause) };
  if (/resistance|res pen|res\.?\s*pen/.test(text)) return { target: 'resPen', element: elementIn(clause) };
  if (/damage they take|damage taken by/.test(text)) return { target: 'dmgBonus', element: elementIn(clause) };
  if (/\batk\b/.test(text)) return { target: 'atk', element: null };
  if (/\bdmg\b|damage/.test(text)) {
    const element = elementIn(clause);
    if (element) return { target: 'dmgBonus', element };
    // Element-specific DMG is stored separately; generic DMG stays generic.
    return { target: 'dmgBonus', element: null };
  }
  return { target: null, element: null };
}

function makeEffect(gameId: number, abilityName: string, target: string, magnitude: number, index: number, targetElement: (typeof ELEMENTS)[number] | null = null): ActiveEffect {
  const isStat = STAT_TARGETS.has(target);
  const definition: EffectDefinition = {
    effect_id: `additional-ability.${gameId}.${index}`,
    display_name: abilityName,
    source_type: 'character',
    source_id: String(gameId),
    effect_type: 'buff',
    target_stat: target as EffectDefinition['target_stat'],
    target_element: targetElement ?? undefined,
    magnitude,
    operation: isStat ? 'percent' : 'flat',
    target: 'self',
    trigger: 'always',
    condition: null,
    duration_sec: null,
    max_stacks: 1,
    stack_rule: 'none',
    refresh_rule: 'none',
    priority: 1,
    source_reference: 'data/normalized/additional-abilities-structured.json',
    verification_status: 'estimated',
  };
  return { definition, stacks: 1, appliedAt: 0, expiresAt: null, targetIndexes: [] };
}

function conditionTag(clause: string): string | null {
  const text = clause.toLowerCase();
  if (/hp.*(50|half)|below 50|less than 50/.test(text)) return 'hp_low';
  if (/behind/.test(text)) return 'behind';
  if (/stun/.test(text)) return 'stunned';
  if (/chain/.test(text)) return 'chain';
  if (/ultimate/.test(text)) return 'ultimate';
  if (/ex special/.test(text)) return 'ex';
  return null;
}

export interface AdditionalAbilityRuntimeContext {
  tags?: ReadonlySet<string>;
}

export function activeAbilityEffectsForCharacter(
  index: DatasetIndex,
  preset: PartyPreset,
  characterIndex: number,
  context: AdditionalAbilityRuntimeContext = {},
): ActiveEffect[] {
  const members = getPartyMembers(preset.characters.map((c) => index.characters.get(c.characterId)!.gameId), index);
  const activations = evaluatePartyAbilities(members);
  const member = members[characterIndex];
  if (!member) return [];
  const activeAbilities = activations.filter((entry) => entry.gameId === member.gameId && entry.active);
  const runtimeTags = context.tags ?? new Set(['stunned', 'chain', 'ultimate', 'ex', 'basic', 'dodge', 'swap']);

  const effects: ActiveEffect[] = [];
  let effectIndex = 0;
  for (const activation of activeAbilities) {
    const raw = structuredRaw(member.gameId) ?? activation.effectText;
    const clauses = raw
      .split(/(?<=[.!?])\s+|\n+|,|;|\band\b|\bwhile\b|\bwhen\b|\bafter\b|\bupon\b/i)
      .map((part) => part.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      const increaseMatches = [...clause.matchAll(/(?:increases?|boosted|enhanced|raised)\s*(?:by)?\s*(\d+(?:\.\d+)?)\s*%/gi)].map((match) => Number(match[1]) / 100);
      const percents = increaseMatches.length > 0 ? increaseMatches : [...clause.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((match) => Number(match[1]) / 100);
      if (percents.length === 0) continue;
      const clauseTag = conditionTag(clause);
      if (clauseTag && !runtimeTags.has(clauseTag)) continue;
      const inferred = inferTarget(clause);
      if (!inferred.target) continue;
      for (const percent of percents) {
        const activeEffect = makeEffect(member.gameId, activation.abilityName, inferred.target, percent, effectIndex++, inferred.element);
        activeEffect.targetIndexes = [characterIndex];
        effects.push(activeEffect);
      }
    }
  }
  return effects;
}
