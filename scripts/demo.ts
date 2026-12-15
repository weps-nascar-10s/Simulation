/**
 * End-to-end demo: preset -> town stats -> battle -> score.
 * Uses an example preset and the synthetic enemy fixture.
 *
 * Usage: node scripts/demo.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDataset, indexDataset } from '../src/data/dataset.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { battleResult, createBattleState, enemyFromRecord, runBattle } from '../src/combat/battle.ts';
import { FIXTURE_ACTIONS } from '../src/combat/actions.ts';
import type { BattleState } from '../src/combat/types.ts';
import { DAMAGE_SCORE_RULE, TIME_SCORE_RULE, scoreBattle } from '../src/score/model.ts';
import type { PartyPreset } from '../src/domain/types.ts';

const dataset = loadDataset();
const index = indexDataset(dataset);
const preset = JSON.parse(readFileSync(join(process.cwd(), 'data', 'presets', 'example_party.json'), 'utf8')) as PartyPreset;

const party = resolvePartySnapshot(index, preset);
console.log(`Party: ${party.presetName}`);
for (const c of party.characters) {
  const s = c.townStats;
  console.log(
    `${c.characterName} Lv.${c.level} | ATK ${s.atk} HP ${s.hp} DEF ${s.def} CRIT ${(s.critRate * 100).toFixed(1)}% CD ${(s.critDmg * 100).toFixed(1)}% | engine ${c.engine?.name ?? 'none'}`,
  );
  for (const w of c.warnings) console.log(`  ! ${w}`);
}

// Real Nanoka enemy (Lockspring, card 30003) scaled to level 70. It is weak to physical and electric.
const enemyRecord = dataset.enemies.find((e) => e.gameId === '30003');
if (!enemyRecord) throw new Error('Enemy card 30003 is missing; run scripts/collect-nanoka-monsters.ts and build-dataset.ts');
const demoEnemy = enemyFromRecord(enemyRecord, 70);
console.log(
  `Enemy: ${demoEnemy.name} Lv.${demoEnemy.level} | HP ${Math.round(demoEnemy.hp)} DEF ${Math.round(demoEnemy.def)} Daze ${Math.round(demoEnemy.maxDaze ?? 0)} | weak to ${enemyRecord.weakness.join(', ') || 'none'}`,
);
let state = createBattleState(party, demoEnemy, { timeLimit: 120 });
// Nekomata's physical basic attack is a weakness hit on Lockspring.
const choose = (_s: BattleState): string => 'basic';
state = runBattle(state, choose, FIXTURE_ACTIONS, 60);
const result = battleResult(state);
const score = scoreBattle(result, DAMAGE_SCORE_RULE);
const timeScore = scoreBattle(result, TIME_SCORE_RULE);

console.log(`\nBattle: ${result.status} in ${result.time.toFixed(1)}s, damage ${Math.round(result.totalDamage)}, actions ${result.actions}`);
console.log('Damage by element:');
for (const entry of result.log) {
  if (entry.type === 'damage' || entry.type === 'anomaly') {
    console.log(`  ${entry.time.toFixed(1)}s [${entry.element ?? 'unknown'}] ${entry.message}`);
  }
}

console.log(`\nScore rule ${score.ruleId}: ${score.score}/${score.maxScore} (verified: ${score.verified})`);
console.log(`Time score rule ${timeScore.ruleId}: ${timeScore.score}/${timeScore.maxScore} (verified: ${timeScore.verified})`);
console.log(`  time limit ${result.timeLimit}s, time used ${result.time.toFixed(1)}s, remaining ${Math.max(0, result.timeLimit - result.time).toFixed(1)}s`);
for (const part of timeScore.breakdown) console.log(`  ${part.label}: ${part.value}`);
console.log(`Log lines: ${result.log.length}`);
console.log('Note: enemy stats are Nanoka data, but action multipliers are fixtures and the damage/score models are v0. See docs/COMBAT_RULES.md.');
