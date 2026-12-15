import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDataset, indexDataset } from '../src/data/dataset.ts';
import { resolveCharacterSnapshot } from '../src/calc/preset.ts';
import { characterPreset, disc, mainStat } from './fixtures.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);

test('baseline preset without equipment resolves the character town stats', () => {
  const snapshot = resolveCharacterSnapshot(index, characterPreset({ level: 60, ascension: 5, coreLevel: 0 }));
  assert.equal(snapshot.characterName, 'Nekomata');
  assert.ok(Math.abs(snapshot.baseStats.atk - 835.6) <= 1);
  assert.ok(snapshot.warnings.some((w) => w.includes('No W-Engine')));
});

test('equipping Steel Cushion adds its base ATK to the ATK base', () => {
  const steelCushion = dataset.engines.find((e) => e.names.en === 'Steel Cushion');
  assert.ok(steelCushion, 'Steel Cushion must be in the engine dataset');
  const baseline = resolveCharacterSnapshot(index, characterPreset());
  const withEngine = resolveCharacterSnapshot(index, characterPreset({ engineId: steelCushion.id }));
  assert.ok(withEngine.townStats.atk - baseline.townStats.atk >= 600, 'engine base ATK must apply');
  assert.ok(withEngine.engine?.baseAtk === steelCushion.baseAtkMax);
});

test('ATK% applies to the base that includes the engine ATK; flat ATK is added after', () => {
  const engine = dataset.engines.find((e) => e.names.en === 'Steel Cushion')!;
  const base = resolveCharacterSnapshot(index, characterPreset({ engineId: engine.id }));
  const withPercent = resolveCharacterSnapshot(
    index,
    characterPreset({
      engineId: engine.id,
      discs: [disc(4, { mainStat: mainStat('atk', 0.3), statOrigin: 'fixture' })],
    }),
  );
  const growth = withPercent.townStats.atk - base.townStats.atk;
  const expected = 0.3 * base.townStats.atk;
  assert.ok(Math.abs(growth - expected) < 1, `ATK% grew ${growth}, expected ${expected}`);

  const withFlat = resolveCharacterSnapshot(
    index,
    characterPreset({
      engineId: engine.id,
      discs: [disc(1, { subStats: [{ stat: 'atk', value: 19 }], statOrigin: 'fixture' })],
    }),
  );
  assert.equal(Math.round(withFlat.townStats.atk - base.townStats.atk), 19);
});

test('engine passive effects follow the selected refinement', () => {
  const engine = dataset.engines.find((e) => e.names.en === 'Steel Cushion')!;
  const r1 = resolveCharacterSnapshot(index, characterPreset({ engineId: engine.id, engineRefinement: 1 }));
  const r5 = resolveCharacterSnapshot(index, characterPreset({ engineId: engine.id, engineRefinement: 5 }));

  assert.equal(r1.enginePassive?.name, 'Metal Cat Claws');
  assert.equal(r1.enginePassive?.refinement, 1);
  assert.equal(r1.enginePassive?.effects[0]?.target_element, 'physical');
  assert.equal(r1.enginePassive?.effects[0]?.magnitude, 0.2);
  assert.equal(r5.enginePassive?.effects[0]?.magnitude, 0.4);
  assert.equal(r1.warnings.some((w) => w.includes('passive')), false);
});

test('a conditional-only engine passive is not auto-applied', () => {
  const engine = dataset.engines.find((e) => e.names.en === 'Street Superstar')!;
  const snapshot = resolveCharacterSnapshot(index, characterPreset({ engineId: engine.id }));

  assert.ok(snapshot.enginePassive);
  assert.equal(snapshot.enginePassive.effects.length, 0);
  assert.ok(snapshot.warnings.some((w) => w.includes('not auto-applied')));
});

test('2-piece set bonus adds its unconditional stat', () => {
  const woodpecker = dataset.discSets.find((s) => s.names.en === 'Woodpecker Electro')!;
  const base = resolveCharacterSnapshot(index, characterPreset());
  const withSet = resolveCharacterSnapshot(
    index,
    characterPreset({
      discs: [
        disc(1, { setId: woodpecker.id }),
        disc(2, { setId: woodpecker.id }),
      ],
    }),
  );
  assert.ok(withSet.townStats.critRate > base.townStats.critRate);
  assert.ok(Math.abs(withSet.townStats.critRate - (base.townStats.critRate + 0.08)) < 1e-9);
  assert.equal(withSet.setBonuses[0]?.pieces, 2);
});

test('four-piece text is surfaced but not auto-applied', () => {
  const woodpecker = dataset.discSets.find((s) => s.names.en === 'Woodpecker Electro')!;
  const snapshot = resolveCharacterSnapshot(
    index,
    characterPreset({
      discs: [1, 2, 3, 4].map((slot) => disc(slot as 1 | 2 | 3 | 4, { setId: woodpecker.id })),
    }),
  );
  assert.equal(snapshot.fourPieceEffects.length, 1);
  assert.match(snapshot.fourPieceEffects[0]!, /ATK/);
});

test('invalid presets fail loudly instead of producing numbers', () => {
  assert.throws(
    () => resolveCharacterSnapshot(index, characterPreset({ level: 60, ascension: 0 })),
    /exceeds/,
  );
  assert.throws(() => resolveCharacterSnapshot(index, characterPreset({ characterId: 'zzz:character:9999' })), /Unknown character/);
});
