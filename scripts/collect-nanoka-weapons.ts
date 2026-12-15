/**
 * Nanoka W-Engine detail collector.
 *
 * The /weapon list page only has flavor text. The detail route exposes the
 * actual passive ("talents") for each refinement. The site serves those
 * details as static JSON, so this collector uses the public static files and
 * records the build id. It does not bypass access control.
 *
 * Usage: node scripts/collect-nanoka-weapons.ts [--force] [--limit N]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText, sleep } from './lib/http.ts';

const PAGE = 'https://zzz.nanoka.cc/weapon';
const OUT = join(process.cwd(), 'data', 'raw', 'nanoka', 'weapon_details');
const MANIFEST = join(OUT, 'manifest.json');

interface Entry {
  id: string;
  url: string;
  sha256: string;
  fetched_at: string;
}

interface Manifest {
  source_page: string;
  build: string | null;
  game_version: string | null;
  snapshot_dir: string | null;
  collected_at: string | null;
  entries: Entry[];
  failures: Array<{ id: string; url: string; error: string; at: string }>;
}

function loadManifest(): Manifest {
  if (existsSync(MANIFEST)) return JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest;
  return {
    source_page: PAGE,
    build: null,
    game_version: null,
    snapshot_dir: null,
    collected_at: null,
    entries: [],
    failures: [],
  };
}

function staticBase(html: string): string {
  const direct = /https:\/\/static\.nanoka\.cc\/zzz\/([^/"']+)\/en\/weapon\//.exec(html);
  if (direct) return `https://static.nanoka.cc/zzz/${direct[1]}/`;
  const fallback = /static\.nanoka\.cc\/zzz\/([^/"']+)/.exec(html);
  if (!fallback) throw new Error('Could not find the Nanoka static data build in the page');
  return `https://static.nanoka.cc/zzz/${fallback[1]}/`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const limitArg = args.indexOf('--limit');
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;
  const manifest = loadManifest();

  mkdirSync(OUT, { recursive: true });

  const page = await fetchText(PAGE);
  const base = staticBase(page.body);
  const build = base.split('/zzz/')[1]?.replace(/\/$/, '') ?? null;
  const gameVersion = build?.split('+')[0] ?? null;
  if (!build || !gameVersion) throw new Error('Could not parse the Nanoka build id');

  const list = await fetchText(`${base}weapon.json`);
  const weapons = JSON.parse(list.body) as Record<string, unknown>;
  const ids = Object.keys(weapons).sort((a, b) => Number(a) - Number(b));
  const snapshotDir = gameVersion;
  const dir = join(OUT, snapshotDir);
  mkdirSync(dir, { recursive: true });

  manifest.build = build;
  manifest.game_version = gameVersion;
  manifest.snapshot_dir = snapshotDir;
  manifest.collected_at = new Date().toISOString();

  let fetched = 0;
  for (const id of ids) {
    if (fetched >= limit) break;
    const file = join(dir, `${id}.json`);
    if (!force && existsSync(file)) continue;
    const url = `${base}en/weapon/${id}.json`;
    try {
      const res = await fetchText(url, { timeoutMs: 20000 });
      const payload = JSON.parse(res.body) as unknown;
      writeFileSync(
        file,
        JSON.stringify(
          {
            url: res.url,
            fetched_at: res.fetchedAt,
            game_version: gameVersion,
            build,
            payload,
          },
          null,
          1,
        ),
      );
      manifest.entries = manifest.entries.filter((e) => e.id !== id);
      manifest.entries.push({ id, url: res.url, sha256: res.sha256, fetched_at: res.fetchedAt });
      fetched += 1;
      console.log(`saved weapon ${id}`);
      await sleep(1200);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      manifest.failures.push({ id, url, error: message, at: new Date().toISOString() });
      console.error(`FAILED ${id}: ${message}`);
      if (message.includes('403') || message.includes('429')) {
        console.error('Access blocked. Stopping instead of retrying or evading.');
        break;
      }
    }
  }

  manifest.entries.sort((a, b) => Number(a.id) - Number(b.id));
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  console.log(`done. build ${build}, files ${manifest.entries.length}, failures ${manifest.failures.length}`);
}

await main();
