import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const rawDir = join(process.cwd(), 'data', 'raw', 'nanoka', '3.5.1');
const outPath = join(process.cwd(), 'data', 'normalized', 'additional-abilities.json');

const files = readdirSync(rawDir).filter((file) => /^character_\d+\.json$/.test(file));
const result = files.map((file) => {
  const data = JSON.parse(readFileSync(join(rawDir, file), 'utf8'));
  const gameId = file.match(/character_(\d+)\.json/)![1];
  const payload = data.payloads?.['0'];
  const passive = payload?.passive?.level;
  const firstKey = passive ? Object.keys(passive)[0] : null;
  const entry = firstKey ? passive[firstKey] : null;
  const names: string[] = entry?.name ?? [];
  const descs: string[] = entry?.desc ?? [];
  const index = names.findIndex((name) => /additional ability/i.test(name));
  return {
    gameId,
    name: index >= 0 ? names[index] : null,
    text: index >= 0 ? descs[index] ?? '' : '',
  };
});

mkdirSync(join(process.cwd(), 'data', 'normalized'), { recursive: true });
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(`wrote ${outPath}: ${result.length} characters`);