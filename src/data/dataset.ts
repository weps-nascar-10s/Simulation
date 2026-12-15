import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  CharacterRecord,
  DatasetManifest,
  DiscItemRecord,
  DiscSetRecord,
  EngineRecord,
  EngineScalingTable,
  EnemyRecord,
} from '../domain/types.ts';
import type { AssaultData } from '../domain/assault.ts';
import type { EffectDefinition } from '../domain/types.ts';

export interface Dataset {
  manifest: DatasetManifest;
  characters: CharacterRecord[];
  engines: EngineRecord[];
  discSets: DiscSetRecord[];
  discItems: DiscItemRecord[];
  enemies: EnemyRecord[];
  effects: EffectDefinition[];
  engineScaling: EngineScalingTable;
  assault: AssaultData;
}

export interface DatasetIndex {
  characters: Map<string, CharacterRecord>;
  charactersByGameId: Map<number, CharacterRecord>;
  engines: Map<string, EngineRecord>;
  discSets: Map<string, DiscSetRecord>;
  enemies: Map<string, EnemyRecord>;
  engineScaling: EngineScalingTable;
  assault: AssaultData;
}

export function indexDataset(dataset: Dataset): DatasetIndex {
  return {
    characters: new Map(dataset.characters.map((c) => [c.id, c])),
    charactersByGameId: new Map(dataset.characters.map((c) => [c.gameId, c])),
    engines: new Map(dataset.engines.map((e) => [e.id, e])),
    discSets: new Map(dataset.discSets.map((d) => [d.id, d])),
    enemies: new Map(dataset.enemies.map((e) => [e.id, e])),
    engineScaling: dataset.engineScaling,
    assault: dataset.assault,
  };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** Load the committed normalized dataset from disk. */
export function loadDataset(root = process.cwd()): Dataset {
  const dir = join(root, 'data', 'normalized');
  return {
    manifest: readJson<DatasetManifest>(join(dir, 'manifest.json')),
    characters: readJson<CharacterRecord[]>(join(dir, 'characters.json')),
    engines: readJson<EngineRecord[]>(join(dir, 'engines.json')),
    discSets: readJson<DiscSetRecord[]>(join(dir, 'disc_sets.json')),
    discItems: readJson<DiscItemRecord[]>(join(dir, 'disc_items.json')),
    enemies: readJson<EnemyRecord[]>(join(dir, 'enemies.json')),
    effects: readJson<EffectDefinition[]>(join(dir, 'effects.json')),
    engineScaling: readJson<EngineScalingTable>(join(dir, 'engine_scaling.json')),
    assault: readJson<AssaultData>(join(dir, 'assault.json')),
  };
}
