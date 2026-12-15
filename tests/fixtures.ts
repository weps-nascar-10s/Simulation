import type { CharacterPreset, PartyPreset, PresetDisc } from '../src/domain/types.ts';
import type { StatKey } from '../src/core/stats.ts';

export function characterPreset(overrides: Partial<CharacterPreset> = {}): CharacterPreset {
  return {
    characterId: 'zzz:character:1021',
    level: 60,
    ascension: 5,
    coreLevel: 6,
    skillLevels: { basic: 10, dodge: 10, special: 10, chain: 10, assist: 10 },
    engineId: null,
    engineLevel: 60,
    engineRefinement: 1,
    discs: [],
    manualEffects: [],
    ...overrides,
  };
}

export function partyPreset(overrides: Partial<CharacterPreset>[] = []): PartyPreset {
  const ids = ['zzz:character:1021', 'zzz:character:1011', 'zzz:character:1031'];
  return {
    id: 'test-party',
    name: 'Test Party',
    characters: ids.map((id, i) => characterPreset({ characterId: id, ...(overrides[i] ?? {}) })),
  };
}

export function disc(slot: PresetDisc['slot'], overrides: Partial<PresetDisc> = {}): PresetDisc {
  return {
    slot,
    setId: null,
    rarity: 4,
    level: 15,
    mainStat: null,
    subStats: [],
    statOrigin: 'fixture',
    ...overrides,
  };
}

export function mainStat(stat: StatKey, value: number): PresetDisc['mainStat'] {
  return { stat, value };
}
