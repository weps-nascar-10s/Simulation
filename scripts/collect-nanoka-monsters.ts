/**
 * Nanoka enemy/boss detail collector.
 *
 * The /monster page embeds only card metadata. Each static detail JSON exposes
 * `monster_info`, which holds base HP/ATK/DEF, level curves, elemental
 * resistance and daze values for the card's primary variant. This collector
 * saves the list and every detail in the public static build. It does not
 * bypass access control.
 *
 * Usage: node scripts/collect-nanoka-monsters.ts [--force] [--limit N]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText, sleep } from './lib/http.ts';

const PAGE = 'https://zzz.nanoka.cc/monster';
const OUT = join(process.cwd(), 'data', 'raw', 'nanoka', 'monster_details');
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
  list_url: string | null;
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
    list_url: null,
    collected_at: null,
    entries: [],
    failures: [],
  };
}

function staticBase(html: string): string {
  const direct = /https:\/\/static\.nanoka\.cc\/zzz\/([^/"']+)\//.exec(html);
  if (!direct) throw new Error('Could not find the Nanoka static data build in the page');
  return `https://static.nanoka.cc/zzz/${direct[1]}/`;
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

  const snapshotDir = gameVersion;
  const dir = join(OUT, snapshotDir);
  mkdirSync(dir, { recursive: true });

  const listUrl = `${base}monster.json`;
  const listFile = join(dir, 'monster_list.json');
  if (force || !existsSync(listFile)) {
    const list = await fetchText(listUrl);
    JSON.parse(list.body);
    writeFileSync(
      listFile,
      JSON.stringify({ url: list.url, fetched_at: list.fetchedAt, game_version: gameVersion, build, payload: JSON.parse(list.body) }),
    );
    await sleep(300);
  }
  const listPayload = JSON.parse(readFileSync(listFile, 'utf8')) as { payload: Record<string, unknown> };
  const ids = Object.keys(listPayload.payload).sort((a, b) => Number(a) - Number(b));

  manifest.build = build;
  manifest.game_version = gameVersion;
  manifest.snapshot_dir = snapshotDir;
  manifest.list_url = listUrl;
  manifest.collected_at = new Date().toISOString();

  let fetched = 0;
  for (const id of ids) {
    if (fetched >= limit) break;
    const file = join(dir, `${id}.json`);
    if (!force && existsSync(file)) continue;
    const url = `${base}en/monster/${id}.json`;
    try {
      const res = await fetchText(url, { timeoutMs: 20000 });
      const payload = JSON.parse(res.body);
      if (!payload?.monster_info) throw new Error('Detail has no monster_info');
      writeFileSync(
        file,
        JSON.stringify({ url: res.url, fetched_at: res.fetchedAt, game_version: gameVersion, build, payload }),
      );
      manifest.entries = manifest.entries.filter((e) => e.id !== id);
      manifest.entries.push({ id, url: res.url, sha256: res.sha256, fetched_at: res.fetchedAt });
      fetched += 1;
      if (fetched % 25 === 0) console.log(`saved ${fetched} details (${id})`);
      await sleep(300);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      manifest.failures.push({ id, url, error: message, at: new Date().toISOString() });
      console.error(`FAILED ${id}: ${message}`);
      if (message.includes('403') || message.includes('429') || message.includes('401')) {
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
