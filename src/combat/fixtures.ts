import type { EnemyProfile } from './battle.ts';

/**
 * Synthetic training dummy. It is NOT game data: the values are a test
 * fixture so the engine can run before enemy tables are collected.
 * Any result produced with it must be labelled as synthetic.
 */
export const SYNTHETIC_DUMMY: EnemyProfile = {
  id: 'zzz:enemy:synthetic_dummy',
  name: 'Synthetic Training Dummy',
  level: 60,
  hp: 1_000_000,
  def: 800,
  resistance: {},
  maxDaze: 100,
};

export const SYNTHETIC_BOSS: EnemyProfile = {
  id: 'zzz:enemy:synthetic_boss',
  name: 'Synthetic Boss Fixture',
  level: 70,
  hp: 8_000_000,
  def: 1200,
  resistance: { physical: 0.2 },
  maxDaze: 140,
};
