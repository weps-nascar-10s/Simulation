import type { DatasetIndex } from '../data/dataset.ts';
import type { CharacterPreset, EffectDefinition, PartyPreset } from '../domain/types.ts';
import type { ElementKey, StatBlock, StatKey } from '../core/stats.ts';
import { emptyStats, roundStats } from '../core/stats.ts';
import { computeCharacterBase } from './characterBase.ts';
import { computeEngineStats } from './engine.ts';
import { collectDiscModifiers } from './disc.ts';
import { aggregateStats } from './aggregate.ts';
import { modifier, type StatContribution, type StatModifier } from './modifiers.ts';

/**
 * Preset resolution pipeline:
 *   PresetInput
 *     -> CharacterResolver      (id -> record, level/ascension validation)
 *     -> EquipmentResolver      (engine + discs)
 *     -> EffectResolver         (always-on effects only)
 *     -> StatAggregationEngine  (town stats)
 *     -> StatSnapshot           (immutable, timestamped)
 */

export interface CharacterSnapshot {
  characterId: string;
  characterName: string;
  element: ElementKey;
  level: number;
  ascension: number;
  coreLevel: number;
  baseStats: StatBlock;
  townStats: StatBlock;
  engine: { id: string; name: string; baseAtk: number; refinement: number; approximate: boolean; passiveName?: string } | null;
  enginePassive: { name: string; refinement: number; description: string; effects: EffectDefinition[] } | null;
  /** Always-on manual effects that do not target a town stat (DMG bonus, PEN, stun). */
  manualCombatEffects: EffectDefinition[];
  setBonuses: Array<{ setId: string; name: string; pieces: number }>;
  fourPieceEffects: string[];
  modifiers: StatModifier[];
  contributions: StatContribution[];
  warnings: string[];
  statOrigin: string;
  createdAt: string;
}

export interface PartySnapshot {
  presetId: string;
  presetName: string;
  characters: CharacterSnapshot[];
  warnings: string[];
  createdAt: string;
}

export function resolveCharacterSnapshot(index: DatasetIndex, preset: CharacterPreset): CharacterSnapshot {
  const warnings: string[] = [];
  const character = index.characters.get(preset.characterId);
  if (!character) throw new Error(`Unknown character id: ${preset.characterId}`);

  const baseResult = computeCharacterBase(character, {
    level: preset.level,
    ascension: preset.ascension,
    coreLevel: preset.coreLevel,
  });

  const baseStats = { ...baseResult.stats };
  const modifiers: StatModifier[] = [];

  let engineInfo: CharacterSnapshot['engine'] = null;
  let enginePassive: CharacterSnapshot['enginePassive'] = null;
  const manualCombatEffects: EffectDefinition[] = [];
  if (preset.engineId) {
    const engine = index.engines.get(preset.engineId);
    if (!engine) {
      warnings.push(`Unknown engine id: ${preset.engineId}`);
    } else {
      const stats = computeEngineStats(engine, preset.engineLevel, undefined, index.engineScaling);
      baseStats.atk += stats.baseAtk;
      engineInfo = {
        id: engine.id,
        name: engine.names.en,
        baseAtk: stats.baseAtk,
        refinement: preset.engineRefinement,
        approximate: stats.approximate,
      };
      if (stats.approximate) {
        warnings.push(`${engine.names.en}: engine base ATK is exact only at Lv.60 (linear interpolation used)`);
      }
      if (engine.secondaryStat) {
        const stat = engine.secondaryStat as StatKey;
        const value = stats.secondary[stat];
        if (value !== undefined) {
          const isPercentType = stat === 'critRate' || stat === 'critDmg' || stat === 'penRatio';
          const isFlatStat = stat === 'hp' || stat === 'atk' || stat === 'def' || stat === 'impact' || stat === 'anomalyMastery' || stat === 'anomalyProficiency';
          const operation = isPercentType ? 'flat' : isFlatStat && value < 5 ? 'percent' : 'flat';
          modifiers.push(
            modifier(stat, operation, value, {
              kind: 'engine',
              id: engine.id,
              label: `${engine.names.en} secondary`,
            }),
          );
        }
      }
      if (engine.passive) {
        const level =
          engine.passive.levels.find((l) => l.refinement === preset.engineRefinement) ??
          engine.passive.levels.reduce((best, l) =>
            Math.abs(l.refinement - preset.engineRefinement) < Math.abs(best.refinement - preset.engineRefinement)
              ? l
              : best,
          );
        enginePassive = {
          name: engine.passive.name,
          refinement: level.refinement,
          description: level.description,
          effects: level.effects,
        };
        engineInfo = { ...engineInfo!, passiveName: engine.passive.name };
        if (level.effects.length === 0) {
          warnings.push(`${engine.names.en}: passive text has no unconditional effect this model can apply; not auto-applied`);
        }
      } else {
        warnings.push(`${engine.names.en}: engine passive text is not in the dataset; add it as a manual effect`);
      }
    }
  } else {
    warnings.push('No W-Engine selected');
  }

  if (preset.discs.length !== 6) warnings.push(`Expected 6 drive discs, got ${preset.discs.length}`);
  const discResult = collectDiscModifiers(preset.discs, index.discSets);
  modifiers.push(...discResult.modifiers);
  warnings.push(...discResult.warnings);

  for (const effect of preset.manualEffects) {
    if (effect.trigger !== 'always') continue;
    if (isStatKey(effect.target_stat)) {
      modifiers.push(
        modifier(effect.target_stat, effect.operation === 'percent' ? 'percent' : 'flat', effect.magnitude, {
          kind: 'manual',
          id: effect.effect_id,
          label: effect.display_name,
        }),
      );
    } else if (
      effect.target_stat === 'dmgBonus' ||
      effect.target_stat === 'anomalyDmgBonus' ||
      effect.target_stat === 'resPen' ||
      effect.target_stat === 'defIgnore' ||
      effect.target_stat === 'stunDmgBonus'
    ) {
      manualCombatEffects.push(effect);
    } else {
      warnings.push(`Effect ${effect.effect_id} targets ${effect.target_stat}, which is not supported`);
    }
  }

  const aggregate = aggregateStats(baseStats, modifiers);

  const setBonuses = [...discResult.setPieces.entries()].map(([setId, pieces]) => ({
    setId,
    name: index.discSets.get(setId)?.names.en ?? setId,
    pieces,
  }));

  return {
    characterId: character.id,
    characterName: character.names.en,
    element: character.element,
    level: preset.level,
    ascension: preset.ascension,
    coreLevel: preset.coreLevel,
    baseStats: roundStats(baseStats),
    townStats: aggregate.stats,
    engine: engineInfo,
    enginePassive,
    manualCombatEffects,
    setBonuses,
    fourPieceEffects: discResult.fourPieceText,
    modifiers,
    contributions: aggregate.contributions,
    warnings,
    statOrigin: preset.discs.every((d) => d.statOrigin === 'fixture') ? 'fixture' : 'mixed',
    createdAt: new Date().toISOString(),
  };
}

export function resolvePartySnapshot(index: DatasetIndex, preset: PartyPreset): PartySnapshot {
  if (preset.characters.length !== 3) {
    throw new Error(`A party must contain exactly 3 characters, got ${preset.characters.length}`);
  }
  const characters = preset.characters.map((c) => resolveCharacterSnapshot(index, c));
  const warnings = characters.flatMap((c) => c.warnings.map((w) => `${c.characterName}: ${w}`));
  return {
    presetId: preset.id,
    presetName: preset.name,
    characters,
    warnings,
    createdAt: new Date().toISOString(),
  };
}

function isStatKey(value: string): value is StatKey {
  return (
    value === 'hp' ||
    value === 'atk' ||
    value === 'def' ||
    value === 'impact' ||
    value === 'critRate' ||
    value === 'critDmg' ||
    value === 'anomalyMastery' ||
    value === 'anomalyProficiency' ||
    value === 'penRatio' ||
    value === 'penFlat' ||
    value === 'energyRegen'
  );
}

/** Empty town stat block helper for tests and UI scaffolding. */
export function zeroSnapshot(characterId: string, characterName: string, element: ElementKey = 'unknown'): CharacterSnapshot {
  return {
    characterId,
    characterName,
    element,
    level: 1,
    ascension: 0,
    coreLevel: 0,
    baseStats: emptyStats(),
    townStats: emptyStats(),
    engine: null,
    enginePassive: null,
    manualCombatEffects: [],
    setBonuses: [],
    fourPieceEffects: [],
    modifiers: [],
    contributions: [],
    warnings: [],
    statOrigin: 'fixture',
    createdAt: new Date().toISOString(),
  };
}
