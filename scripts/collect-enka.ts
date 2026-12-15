/**
 * Enka.Network public data store collector.
 *
 * Enka publishes the parsed game tables used by its API in a public GitHub
 * repository (EnkaNetwork/API-docs). These files are the numeric backbone of
 * the stat engine: base props, growth props, promotion props, core
 * enhancement props, W-Engine base values, and drive disc set bonuses.
 *
 * Usage: node scripts/collect-enka.ts [--force]
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText, sha256 } from './lib/http.ts';

const STORE = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz';
const FILES = ['avatars', 'weapons', 'equipments', 'property'] as const;
const OUT = join(process.cwd(), 'data', 'raw', 'enka');

async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  mkdirSync(OUT, { recursive: true });
  const manifestPath = join(OUT, 'manifest.json');
  const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { entries: unknown[] })
    : { entries: [] as unknown[] };

  for (const name of FILES) {
    const url = `${STORE}/${name}.json`;
    const file = join(OUT, `${name}.json`);
    if (existsSync(file) && !force) {
      console.log(`skip ${name} (already collected)`);
      continue;
    }
    try {
      const res = await fetchText(url, { retries: 3 });
      writeFileSync(file, res.body);
      manifest.entries.push({ url, status: res.status, sha256: res.sha256, fetched_at: res.fetchedAt, file: `${name}.json` });
      console.log(`saved ${name}.json (${res.body.length} bytes, sha ${res.sha256.slice(0, 12)})`);
    } catch (error) {
      console.error(`FAILED ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  writeFileSync(manifestPath, JSON.stringify({ site: 'enka', collected_at: new Date().toISOString(), source: STORE, entries: manifest.entries }, null, 2));
  // Guard against duplicated manifest entries when the script is re-run.
  const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as { entries: Array<{ file: string; sha256: string }> };
  const seen = new Set<string>();
  parsed.entries = parsed.entries.filter((e) => (seen.has(e.file) ? false : (seen.add(e.file), true)));
  writeFileSync(manifestPath, JSON.stringify(parsed, null, 2));
  console.log(`done: ${sha256('enka') ? '' : ''}${FILES.length} store files processed`);
}

await main();
