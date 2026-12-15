import { readFileSync } from 'node:fs';
import type { DatasetIndex } from '../data/dataset.ts';
import type { PartyPreset } from '../domain/types.ts';
import type { ActiveEffect } from '../effects/engine.ts';
import type { EffectDefinition } from '../domain/types.ts';
import { getPartyMembers, evaluatePartyAbilities } from './party.ts';

const STAT_TARGETS = new Set(['critRate', 'critDmg', 'atk']);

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

function inferTarget(clause: string): 'critRate' | 'critDmg' | 'atk' | 'dmgBonus' | 'defIgnore' | 'stunDmgBonus' | 'resPen' | 'anomalyDmgBonus' | null {
  const text = clause.toLowerCase();
  if (/crit(?:ical)?\s*rate/.test(text)) return 'critRate';
  if (/crit(?:ical)?\s*dmg|crit(?:ical)?\s*damage/.test(text)) return 'critDmg';
  if (/stun dmg|stun damage/.test(text)) return 'stunDmgBonus';
  if (/ignore.*def|def.*ignore/.test(text)) return 'defIgnore';
  if (/anomaly dmg|disorder dmg|corruption dmg/.test(text)) return 'anomalyDmgBonus';
  if (/resistance|res pen|res\.?\s*pen/.test(text)) return 'resPen';
  if (/\batk\b/.test(text)) return 'atk';
  if (/\bdmg\b|damage/.test(text)) return 'dmgBonus';
  return null;
}

function makeEffect(gameId: number, abilityName: string, target: string, magnitude: number, index: number): ActiveEffect {
  const isStat = STAT_TARGETS.has(target);
  const definition: EffectDefinition = {
    effect_id: `additional-ability.${gameId}.${index}`,
    display_name: abilityName,
    source_type: 'character',
    source_id: String(gameId),
    effect_type: 'buff',
    target_stat: target as EffectDefinition['target_stat'],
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

export function activeAbilityEffectsForCharacter(
  index: DatasetIndex,
  preset: PartyPreset,
  characterIndex: number,
): ActiveEffect[] {
  const members = getPartyMembers(preset.characters.map((c) => index.characters.get(c.characterId)!.gameId), index);
  const activations = evaluatePartyAbilities(members);
  const member = members[characterIndex];
  if (!member) return [];
  const activeAbilities = activations.filter((entry) => entry.gameId === member.gameId && entry.active);

  const effects: ActiveEffect[] = [];
  let effectIndex = 0;
  for (const activation of activeAbilities) {
    const raw = structuredRaw(member.gameId) ?? activation.effectText;
    const clauses = raw.split(/(?<=[.!?])\s+|\n+|,|;/).filter(Boolean);
    for (const clause of clauses) {
      const percents = [...clause.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((match) => Number(match[1]) / 100);
      if (percents.length === 0) continue;
      const target = inferTarget(clause);
      if (!target) continue;
      for (const percent of percents) {
        const activeEffect = makeEffect(member.gameId, activation.abilityName, target, percent, effectIndex++);
        activeEffect.targetIndexes = [characterIndex];
        effects.push(activeEffect);
      }
    }
  }
  return effects;
}
