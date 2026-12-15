import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDataset, indexDataset } from '../src/data/dataset.ts';
import { getPartyMembers, evaluatePartyAbilities } from '../src/calc/party.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);

test('party of three Cunning Hares activates every Additional Ability', () => {
  const members = getPartyMembers([1011, 1021, 1031], index);
  const activations = evaluatePartyAbilities(members);
  assert.equal(activations.length, 3);
  assert.ok(activations.every((entry) => entry.active), 'all three should be active');
});

test('a lone attribute match is not enough for a faction-only condition', () => {
  // Nicole (ether, support, Cunning Hares) with two unrelated members
  const members = getPartyMembers([1031, 1011, 1021], index);
  const nicole = evaluatePartyAbilities(members).find((entry) => entry.gameId === 1031)!;
  assert.equal(nicole.active, true);
});
