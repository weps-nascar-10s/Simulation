import { loadDataset, indexDataset } from '../src/data/dataset.ts';
import { readFileSync } from 'node:fs';
import { optimizeAssaultParty } from '../src/ai/assaultOptimizer.ts';

const args = process.argv.slice(2);
function getArg(name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

const dataset = loadDataset();
const index = indexDataset(dataset);
const presetPath = getArg('--preset') ?? 'data/presets/example_party.json';
const preset = JSON.parse(readFileSync(presetPath, 'utf8'));
const season = Number(getArg('--season') ?? 30);
const bossIndex = Number(getArg('--boss') ?? 0);
const skillLevel = Number(getArg('--skill-level') ?? 12);
const skillUses = Number(getArg('--skill-uses') ?? 2);
const timeLimit = Number(getArg('--time') ?? 180);
const stunUptime = Number(getArg('--stun-uptime') ?? 1);

const result = optimizeAssaultParty(index, preset, {
  season,
  bossIndex,
  skillLevel,
  skillUses,
  timeLimit,
  stunUptime,
});

console.log(JSON.stringify(result, null, 2));
