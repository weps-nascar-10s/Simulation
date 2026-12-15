import type { EnemyCurve, EnemyRecord } from '../domain/types.ts';
import type { EnemyProfile } from './battle.ts';

/**
 * Enemy stat scaling.
 *
 * The Nanoka frontend computes a scaled stat as
 *   stat(level) = base * curve[min(level - 1, last)] / ratio
 * for HP, ATK, DEF and daze. This module uses the same formula and rejects
 * levels outside the curve instead of clamping silently.
 */
export function enemyStatAtLevel(base: number, curve: EnemyCurve, level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > curve.values.length) {
    throw new Error(`Enemy level out of range (1-${curve.values.length}): ${level}`);
  }
  const ratio = curve.ratio;
  if (!(ratio > 0)) throw new Error(`Enemy curve has invalid ratio: ${ratio}`);
  return (base * curve.values[level - 1]!) / ratio;
}

export function enemyProfileFromRecord(record: EnemyRecord, level = record.level): EnemyProfile {
  return {
    id: record.id,
    name: record.name,
    level,
    hp: enemyStatAtLevel(record.baseHp, record.curves.hp, level),
    def: enemyStatAtLevel(record.baseDef, record.curves.defence, level),
    resistance: record.resistance,
    maxDaze: enemyStatAtLevel(record.baseDaze, record.curves.stun, level),
  };
}
