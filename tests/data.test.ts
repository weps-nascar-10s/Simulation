import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDataset } from '../src/data/dataset.ts';
import { characterId, discSetId, engineId } from '../src/core/ids.ts';

const dataset = loadDataset();

test('every entity has a namespaced id built from its game id', () => {
  for (const c of dataset.characters) assert.equal(c.id, characterId(c.gameId));
  for (const e of dataset.engines) assert.equal(e.id, engineId(e.gameId));
  for (const d of dataset.discSets) assert.equal(d.id, discSetId(d.gameId));
});

test('ids are unique', () => {
  const charIds = new Set(dataset.characters.map((c) => c.id));
  const engineIds = new Set(dataset.engines.map((e) => e.id));
  const setIds = new Set(dataset.discSets.map((d) => d.id));
  assert.equal(charIds.size, dataset.characters.length);
  assert.equal(engineIds.size, dataset.engines.length);
  assert.equal(setIds.size, dataset.discSets.length);
});

test('every entity carries at least one source with a collection time', () => {
  for (const c of dataset.characters) {
    assert.ok(c.sources.length >= 1, `${c.id} has no source`);
    for (const s of c.sources) {
      assert.ok(s.source_url.startsWith('http'), `${c.id} source url`);
      assert.ok(!Number.isNaN(Date.parse(s.collected_at)), `${c.id} collected_at`);
      assert.ok(s.game_version, `${c.id} game version`);
    }
  }
});

test('numeric data stays in plausible ranges', () => {
  for (const c of dataset.characters) {
    assert.ok(c.rarity === 3 || c.rarity === 4, `${c.id} rarity ${c.rarity}`);
    assert.ok(c.baseProps['12101']! > 0 && c.baseProps['12101']! < 1000, `${c.id} base atk`);
    assert.ok(c.coreEnhancementProps.length >= 6, `${c.id} core levels`);
    assert.ok(c.growthProps['11101']! > 0, `${c.id} growth`);
    assert.ok(c.levelBreakthrough.length === 6, `${c.id} breakthrough rows`);
  }
  for (const e of dataset.engines) {
    assert.ok(e.baseAtkMax >= e.mainStatBase, `${e.id} base atk order`);
    assert.ok(e.baseAtkMax > 0, `${e.id} base atk zero`);
  }
});

test('engine passives come from the detail source and stay marked estimated', () => {
  const withPassive = dataset.engines.filter((e) => e.passive !== null);
  assert.ok(withPassive.length > 0, 'at least one engine must have passive text');
  assert.ok(withPassive.some((e) => e.names.en === 'Steel Cushion'));
  assert.ok(dataset.engines.some((e) => e.passive?.levels.some((l) => l.effects.length > 0)));

  for (const engine of withPassive) {
    assert.ok(engine.effectText, `${engine.id} effect text`);
    for (const level of engine.passive!.levels) {
      assert.ok(level.description.length > 0, `${engine.id} R${level.refinement} description`);
      for (const effect of level.effects) {
        assert.equal(effect.source_type, 'engine');
        assert.equal(effect.source_id, engine.id);
        assert.equal(effect.verification_status, 'estimated');
        assert.ok(effect.magnitude > 0, `${effect.effect_id} magnitude`);
      }
    }
  }
});

test('disc sets expose a 2-piece or 4-piece text and valid stats', () => {
  for (const set of dataset.discSets) {
    assert.ok(set.twoPieceText.length > 0 || set.fourPieceText.length > 0, `${set.id} has no text`);
    for (const value of Object.values(set.twoPieceStats)) {
      assert.ok(typeof value === 'number' && value > 0 && value < 100, `${set.id} set stat ${value}`);
    }
  }
});

test('manifest counts match the stored arrays', () => {
  assert.equal(dataset.manifest.counts.characters, dataset.characters.length);
  assert.equal(dataset.manifest.counts.engines, dataset.engines.length);
  assert.equal(dataset.manifest.counts.discSets, dataset.discSets.length);
  assert.equal(dataset.manifest.counts.discItems, dataset.discItems.length);
  assert.equal(dataset.manifest.counts.enemies, dataset.enemies.length);
  assert.match(dataset.manifest.game_version, /^\d+\.\d+\.\d+$/);
});

test('every disc item points at a known set and a valid slot', () => {
  const sets = new Set(dataset.discSets.map((s) => s.id));
  for (const item of dataset.discItems) {
    assert.ok(sets.has(item.setId), `${item.id} references unknown set ${item.setId}`);
    assert.ok(item.slot >= 1 && item.slot <= 6, `${item.id} slot ${item.slot}`);
  }
});

test('enemy records come from Nanoka details with stats, curves and resistances', () => {
  assert.ok(dataset.enemies.length > 100, 'enemy dataset must be populated');
  const sample = dataset.enemies.find((e) => e.gameId === '10000');
  assert.ok(sample, 'Tyrfing card 10000 must exist');
  assert.equal(sample.name, 'Tyrfing');
  assert.equal(sample.synthetic, false);
  assert.equal(sample.baseHp, 1123);
  assert.equal(sample.baseDaze, 600);
  assert.equal(sample.resistance.ice, -0.2);
  assert.ok(sample.weakness.includes('ice'));
  assert.ok(sample.sources.some((s) => s.source_url.endsWith('/en/monster/10000.json')));

  for (const enemy of dataset.enemies) {
    assert.equal(enemy.synthetic, false, `${enemy.id} synthetic`);
    assert.ok(enemy.baseHp > 0 && enemy.baseAtk > 0 && enemy.baseDef >= 0 && enemy.baseDaze > 0, `${enemy.id} base stats`);
    for (const curve of [enemy.curves.hp, enemy.curves.attack, enemy.curves.defence, enemy.curves.stun]) {
      assert.ok(curve.values.length > 0 && curve.ratio > 0, `${enemy.id} curve`);
    }
    for (const value of Object.values(enemy.resistance)) {
      assert.ok(value > -1 && value < 1, `${enemy.id} resistance ${value}`);
    }
  }
});
