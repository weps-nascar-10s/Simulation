import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const input = join(process.cwd(), 'data', 'normalized', 'additional-abilities.json');
const output = join(process.cwd(), 'data', 'normalized', 'additional-abilities-parsed.json');
const data = JSON.parse(readFileSync(input, 'utf8'));

function classifyCondition(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('support') && lower.includes('stun')) return 'support_or_stun';
  if (lower.includes('support')) return 'support';
  if (lower.includes('stun')) return 'stun';
  if (lower.includes('same attribute') && lower.includes('faction')) return 'same_attribute_or_faction';
  if (lower.includes('same attribute')) return 'same_attribute';
  if (lower.includes('same faction')) return 'same_faction';
  return 'unknown';
}

const parsed = data.map((entry: any) => {
  const parts = String(entry.text).split('\n');
  const condition = parts[0]?.trim() ?? '';
  const effect = parts.slice(1).join('\n').trim();
  return {
    gameId: entry.gameId,
    name: entry.name,
    conditionText: condition,
    conditionType: classifyCondition(condition),
    effectText: effect,
  };
});

writeFileSync(output, JSON.stringify(parsed, null, 2));
console.log(`wrote ${output}: ${parsed.length} entries`);
