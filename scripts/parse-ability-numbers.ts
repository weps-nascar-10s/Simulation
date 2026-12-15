import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const input = join(process.cwd(), 'data', 'normalized', 'additional-abilities-parsed.json');
const output = join(process.cwd(), 'data', 'normalized', 'additional-abilities-structured.json');
const data = JSON.parse(readFileSync(input, 'utf8'));

function stripColor(s: string): string {
  return s.replace(/<color=#[0-9A-Fa-f]{6}>/g, '').replace(/<\/color>/g, '').replace(/<[^>]+>/g, '');
}

const result = data.map((entry: any) => {
  const clean = stripColor(String(entry.effectText ?? ''));
  const percents: number[] = [];
  const pctRegex = /(\d+(?:\.\d+)?)\s*%/g;
  let m;
  while ((m = pctRegex.exec(clean)) !== null) percents.push(Number(m[1]) / 100);
  const stackMatch = clean.match(/stack(?:ing|s)?(?:\s+up)?\s+to\s+(\d+)\s+times/i);
  const stacks = stackMatch ? Number(stackMatch[1]) : null;
  const durMatch = clean.match(/for\s+(\d+(?:\.\d+)?)\s*s\b/i);
  const duration = durMatch ? Number(durMatch[1]) : null;
  const cdMatch = clean.match(/once every (\d+(?:\.\d+)?)\s*s/i);
  const cooldown = cdMatch ? Number(cdMatch[1]) : null;
  const energyMatch = clean.match(/extra\s+(\d+(?:\.\d+)?)\s*Energy/i);
  const energy = energyMatch ? Number(energyMatch[1]) : null;
  return {
    gameId: entry.gameId,
    name: entry.name,
    conditionType: entry.conditionType,
    conditionText: entry.conditionText,
    effect: {
      percents,
      stacks,
      durationSec: duration,
      cooldownSec: cooldown,
      energy,
      raw: clean,
    },
  };
});

writeFileSync(output, JSON.stringify(result, null, 2));
console.log(`wrote ${output}: ${result.length} entries`);