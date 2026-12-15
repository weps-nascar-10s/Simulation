import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatasetIndex } from '../data/dataset.ts';

export interface PartyMember {
  gameId: number;
  name: string;
  element: string;
  profession: string;
  faction: string | null;
}

export interface ParsedAdditionalAbility {
  gameId: string;
  name: string;
  conditionText: string;
  conditionType: string;
  effectText: string;
}

export interface AbilityActivation {
  gameId: number;
  characterName: string;
  abilityName: string;
  active: boolean;
  conditionText: string;
  effectText: string;
}

const PROFESSIONS = ['support', 'stun', 'attack', 'anomaly', 'rupture', 'defense', 'armorer'];

export function getPartyMembers(gameIds: number[], index: DatasetIndex): PartyMember[] {
  return gameIds.map((gameId) => {
    const character = index.charactersByGameId.get(gameId);
    if (!character) throw new Error(`Unknown character gameId ${gameId}`);
    return {
      gameId: character.gameId,
      name: character.names.en,
      element: character.element,
      profession: character.profession,
      faction: character.faction,
    };
  });
}

export function loadAdditionalAbilities(root = process.cwd()): ParsedAdditionalAbility[] {
  return JSON.parse(readFileSync(join(root, 'data', 'normalized', 'additional-abilities-parsed.json'), 'utf8')) as ParsedAdditionalAbility[];
}

function sameAttribute(a: PartyMember, b: PartyMember): boolean {
  return a.element === b.element;
}

function sameFaction(a: PartyMember, b: PartyMember): boolean {
  return a.faction !== null && a.faction === b.faction;
}

export function conditionHolds(conditionText: string, member: PartyMember, others: PartyMember[]): boolean {
  const text = conditionText.toLowerCase();
  let active = false;

  if (text.includes('same attribute or faction')) {
    if (others.some((other) => sameAttribute(member, other) || sameFaction(member, other))) active = true;
  }
  if (text.includes('same faction')) {
    if (others.some((other) => sameFaction(member, other))) active = true;
  }
  if (text.includes('same attribute')) {
    if (others.some((other) => sameAttribute(member, other))) active = true;
  }

  const professionSet = new Set<string>();
  for (const profession of PROFESSIONS) {
    if (text.includes(profession)) professionSet.add(profession);
  }
  if (professionSet.size > 0 && (text.includes('character') || text.includes('is a') || text.includes('is an'))) {
    if (others.some((other) => professionSet.has(other.profession.toLowerCase()))) active = true;
  }

  return active;
}

export function evaluatePartyAbilities(
  members: PartyMember[],
  abilities: ParsedAdditionalAbility[] = loadAdditionalAbilities(),
): AbilityActivation[] {
  return members.flatMap((member) => {
    const others = members.filter((candidate) => candidate !== member);
    return abilities
      .filter((ability) => Number(ability.gameId) === member.gameId)
      .map((ability) => ({
        gameId: member.gameId,
        characterName: member.name,
        abilityName: ability.name,
        active: conditionHolds(ability.conditionText, member, others),
        conditionText: ability.conditionText,
        effectText: ability.effectText,
      }));
  });
}
