/**
 * Supplemental public source: ZenlessData (public game file mirror).
 *
 * Two small tables make W-Engine level scaling exact:
 *  - WeaponLevelTemplateTb.json  -> level multiplier per rarity and level
 *  - WeaponStarTemplateTb.json   -> breakthrough multiplier for main/secondary
 * The obfuscated field names are mapped in build-dataset.ts by their known
 * values (documented in Enka's formula: 684 = 46 * (1 + 94090/10000 + 44610/10000)).
 *
 * Usage: node scripts/collect-zenlessdata.ts [--force]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText } from './lib/http.ts';

const BASE = 'https://git.mero.moe/dimbreath/ZenlessData/raw/branch/master/FileCfg';
const FILES = ['WeaponLevelTemplateTb', 'WeaponStarTemplateTb'];
const OUT = join(process.cwd(), 'data', 'raw', 'zenlessdata');

async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  mkdirSync(OUT, { recursive: true });
  const manifestPath = join(OUT, 'manifest.json');
  const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as { entries: Array<{ file: string; url: string; sha256: string; fetched_at: string }> })
    : { entries: [] as Array<{ file: string; url: string; sha256: string; fetched_at: string }> };

  for (const name of FILES) {
    const url = `${BASE}/${name}.json`;
    const file = join(OUT, `${name}.json`);
    if (existsSync(file) && !force) {
      console.log(`skip ${name}`);
      continue;
    }
    try {
      const res = await fetchText(url, { retries: 2 });
      writeFileSync(file, res.body);
      manifest.entries = manifest.entries.filter((e) => e.file !== `${name}.json`);
      manifest.entries.push({ file: `${name}.json`, url, sha256: res.sha256, fetched_at: res.fetchedAt });
      console.log(`saved ${name}.json (${res.body.length} bytes)`);
    } catch (error) {
      console.error(`FAILED ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  writeFileSync(manifestPath, JSON.stringify({ site: 'zenlessdata', collected_at: new Date().toISOString(), source: BASE, entries: manifest.entries }, null, 2));
}

await main();
