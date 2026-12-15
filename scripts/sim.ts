/**
 * Command line runner for the simulator.
 *
 * Usage:
 *   node scripts/sim.ts --list enemies|characters|engines
 *   node scripts/sim.ts [--preset FILE] [--enemy ID|NAME] [--level N]
 *                       [--time SEC] [--policy scripted|greedy]
 *                       [--max-actions N] [--json]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { runSimulation, type PolicyName } from '../src/sim/run.ts';
import type { PartyPreset } from '../src/domain/types.ts';

const HELP = `Usage:
  node scripts/sim.ts --list enemies|characters|engines
  node scripts/sim.ts [--preset FILE] [--enemy ID|NAME] [--level N]
                      [--time SEC] [--policy scripted|greedy]
                      [--max-actions N] [--json]

Options:
  --preset FILE      Party preset JSON (default: data/presets/example_party.json)
  --enemy ID|NAME    Enemy card id, variant id or name (default: 10000)
  --level N          Enemy level 1-100 (default: 60)
  --time SEC         Battle time limit in seconds (default: 120)
  --policy NAME      scripted or greedy (default: scripted)
  --max-actions N    Maximum actions before stopping (default: 200)
  --json             Print the result as JSON
  --help             Show this help

Action multipliers are fixtures, not game skill data. Score rules are unverified.`;

function parseArgs(argv: string[]): Map<string, string | boolean> {
  const out = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'json' || key === 'help') {
      out.set(key, true);
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for --${key}`);
    out.set(key, value);
    i += 1;
  }
  return out;
}

function numberArg(args: Map<string, string | boolean>, key: string, fallback: number): number {
  const raw = args.get(key);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`--${key} must be a number`);
  return value;
}

function list(kind: string, dataset: ReturnType<typeof loadDataset>): void {
  if (kind === 'enemies') {
    console.log('id\tvariant\trarity\tname\tweakness\tcategory');
    for (const e of dataset.enemies) {
      console.log(`${e.gameId}\t${e.variantId}\t${e.rarity}\t${e.name}\t${e.weakness.join('/') || '-'}\t${e.category}`);
    }
    return;
  }
  if (kind === 'characters') {
    console.log('id\tname\telement\tprofession');
    for (const c of dataset.characters) {
      console.log(`${c.gameId}\t${c.names.en}\t${c.element}\t${c.profession}`);
    }
    return;
  }
  if (kind === 'engines') {
    console.log('id\tname\trarity\tauto_passive_effects');
    for (const e of dataset.engines) {
      const effects = e.passive?.levels.reduce((sum, l) => sum + l.effects.length, 0) ?? 0;
      console.log(`${e.gameId}\t${e.names.en}\t${e.rarity}\t${effects > 0 ? 'yes' : 'no'}`);
    }
    return;
  }
  throw new Error(`Unknown list kind "${kind}". Use enemies, characters or engines.`);
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.has('help')) {
    console.log(HELP);
    return;
  }

  const dataset = loadDataset();
  const listKind = args.get('list');
  if (typeof listKind === 'string') {
    list(listKind, dataset);
    return;
  }

  const index = indexDataset(dataset);
  const presetPath = String(args.get('preset') ?? join('data', 'presets', 'example_party.json'));
  const preset = JSON.parse(readFileSync(presetPath, 'utf8')) as PartyPreset;
  const timeLimit = numberArg(args, 'time', 120);
  const maxActions = numberArg(args, 'max-actions', 200);

  const output = runSimulation(index, preset, {
    enemy: String(args.get('enemy') ?? '10000'),
    level: numberArg(args, 'level', 60),
    timeLimit,
    policy: String(args.get('policy') ?? 'scripted') as PolicyName,
    maxActions,
  });

  if (args.has('json')) {
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  console.log(`Party: ${output.party.name}`);
  console.log(`  Members: ${output.party.characters.map((c) => c.characterName).join(' / ')}`);
  for (const warning of output.party.warnings) console.log(`  ! ${warning}`);
  console.log(
    `Enemy: ${output.enemy.name} [${output.enemy.gameId}] Lv.${output.enemy.level} | HP ${Math.round(output.enemy.hp)} DEF ${Math.round(output.enemy.def)} Daze ${Math.round(output.enemy.maxDaze ?? 0)} | weak to ${output.enemy.weakness.join(', ') || 'none'}`,
  );
  console.log(`Policy: ${output.policy} | time limit ${timeLimit}s | action catalog: FIXTURE`);
  const result = output.battle;
  console.log(
    `Result: ${result.status} in ${result.time.toFixed(1)}s | damage ${Math.round(result.totalDamage)} | actions ${result.actions} | enemy HP left ${Math.round(result.enemyHpRemaining)}`,
  );
  const damage = output.scores.damage;
  const time = output.scores.time;
  console.log(`Score ${damage.ruleId}: ${damage.score}/${damage.maxScore} (verified: ${damage.verified})`);
  console.log(`Time score ${time.ruleId}: ${time.score}/${time.maxScore} (verified: ${time.verified})`);
  console.log('Note: enemy stats are Nanoka data. Action multipliers are fixtures and score rules are unverified v0 models.');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
