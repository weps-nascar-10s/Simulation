/**
 * Stable identifier rules.
 *
 * Display names are never used as identifiers. Game ids are namespaced so
 * records from different sources can coexist and cross-reference safely.
 */

export const ID_PREFIX = {
  character: 'zzz:character:',
  engine: 'zzz:engine:',
  discSet: 'zzz:discset:',
  discItem: 'zzz:discitem:',
  skill: 'zzz:skill:',
  enemy: 'zzz:enemy:',
  content: 'zzz:content:',
  effect: 'zzz:effect:',
} as const;

export function characterId(gameId: number | string): string {
  return ID_PREFIX.character + String(gameId);
}

export function engineId(gameId: number | string): string {
  return ID_PREFIX.engine + String(gameId);
}

export function discSetId(gameId: number | string): string {
  return ID_PREFIX.discSet + String(gameId);
}

export function skillId(gameId: number | string): string {
  return ID_PREFIX.skill + String(gameId);
}

export function enemyId(gameId: string): string {
  return ID_PREFIX.enemy + gameId;
}

export function contentId(gameId: string): string {
  return ID_PREFIX.content + gameId;
}

export function effectId(gameId: string): string {
  return ID_PREFIX.effect + gameId;
}

const GAME_ID_PATTERN = /^zzz:[a-z]+:(\d+|[a-z0-9_-]+)$/;

export function parseGameId(id: string): string | undefined {
  const m = GAME_ID_PATTERN.exec(id);
  return m?.[1];
}

export function assertNamespace(id: string, prefix: string): void {
  if (!id.startsWith(prefix)) {
    throw new Error(`Identifier "${id}" does not start with "${prefix}"`);
  }
}
