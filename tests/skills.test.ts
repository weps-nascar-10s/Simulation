import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../src/data/dataset.ts';
import {
  evaluateSkillFormula,
  findSkillMove,
  skillMovePercent,
  skillRotationPercent,
} from '../src/calc/skills.ts';

const dataset = loadDataset();
const nekomata = dataset.characters.find((c) => c.gameId === 1021);
if (!nekomata) throw new Error('Nekomata is missing from the dataset');

test('Nekomata basic attack has five damage hits and a level-12 total', () => {
  const move = findSkillMove(nekomata.skillMoves, 'Kitty Slash');
  assert.ok(move);
  assert.equal(move.slot, 'basic');
  assert.equal(move.hits.length, 5);
  assert.ok(Math.abs(move.basePercent - 484.3) < 1e-9);
  assert.ok(Math.abs(move.growthPercent - 44.3) < 1e-9);
  assert.ok(Math.abs(skillMovePercent(move, 12) - 971.6) < 1e-9);
});

test('skill level bounds and rotation uses are enforced', () => {
  const move = findSkillMove(nekomata.skillMoves, 'Kitty Slash');
  assert.ok(move);
  assert.throws(() => skillMovePercent(move, 0), /1 to 16/);
  assert.throws(() => skillMovePercent(move, 17), /1 to 16/);
  assert.ok(Math.abs(skillMovePercent(move, 16) - 1148.8) < 1e-9);
  assert.ok(Math.abs(skillRotationPercent(move, 12, 2) - 1943.2) < 1e-9);
  assert.throws(() => skillRotationPercent(move, 12, 0), /positive/);
});

test('multi-parameter skill formulas are evaluated, not summed blindly', () => {
  const params = {
    '1031001': { damage_percentage: 3890, damage_percentage_growth: 360 },
    '1031002': { damage_percentage: 2710, damage_percentage_growth: 250 },
  };
  const formula = '{Skill:1031001, Prop:1001} + {{Skill:1031002, Prop:1001}/3}*3';
  assert.equal(evaluateSkillFormula(formula, params, 1), 6600);
  assert.equal(evaluateSkillFormula(formula, params, 2), 7210);
  assert.equal(evaluateSkillFormula('{CAL:5+AvatarSkillLevel(1)*2.25,100,2}%', {}, 1), null);
});

test('skill moves can be found by id, exact name, or substring', () => {
  const move = nekomata.skillMoves[0]!;
  assert.equal(findSkillMove(nekomata.skillMoves, move.id)?.id, move.id);
  assert.equal(findSkillMove(nekomata.skillMoves, move.name)?.id, move.id);
  assert.equal(findSkillMove(nekomata.skillMoves, 'kitty slash')?.id, move.id);
  assert.equal(findSkillMove(nekomata.skillMoves, 'not a move'), null);
});

test('every normalized character has unique skill move ids', () => {
  const ids = new Set<string>();
  for (const character of dataset.characters) {
    assert.ok(character.skillMoves.length > 0, `${character.names.en} has no damage moves`);
    for (const move of character.skillMoves) {
      assert.ok(!ids.has(move.id), `duplicate skill move id ${move.id}`);
      ids.add(move.id);
      assert.ok(move.basePercent > 0, `${move.id} has no base damage`);
      assert.ok(move.hits.length > 0, `${move.id} has no hits`);
    }
  }
  assert.equal(ids.size, dataset.manifest.counts.skillMoves);
});
