/**
 * Nanoka collector.
 *
 * Nanoka is a SvelteKit site that server-renders its data inside
 * <script type="application/json"> blocks. Each block is a serialized
 * HTTP response ({ status, body: "<json string>" }). We store only the
 * parsed payloads, not the full HTML, so the repository stays small while
 * every value remains traceable to a URL and a collection time.
 *
 * Usage: node scripts/collect-nanoka.ts [--force] [--limit N]
 */
import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText, sha256, sleep, type FetchResult } from './lib/http.ts';

const BASE = 'https://zzz.nanoka.cc';
const OUT = join(process.cwd(), 'data', 'raw', 'nanoka');
const INDEX_FILE = join(OUT, 'manifest.json');

interface IndexEntry {
  url: string;
  status: number;
  sha256: string;
  fetched_at: string;
  game_version: string | null;
  saved_as: string;
  payload_indexes: number[];
}

interface Manifest {
  site: 'nanoka';
  collected_at: string;
  game_version: string | null;
  entries: IndexEntry[];
  failures: Array<{ url: string; error: string; at: string }>;
}

function loadManifest(): Manifest {
  if (existsSync(INDEX_FILE)) {
    return JSON.parse(readFileSync(INDEX_FILE, 'utf8')) as Manifest;
  }
  return { site: 'nanoka', collected_at: new Date().toISOString(), game_version: null, entries: [], failures: [] };
}

function extractPayloads(html: string): unknown[] {
  const blocks = [...html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)];
  const out: unknown[] = [];
  for (const block of blocks) {
    const raw = block[1];
    if (!raw) continue;
    try {
      const outer = JSON.parse(raw) as { body?: unknown };
      if (typeof outer.body === 'string') {
        out.push(JSON.parse(outer.body));
      } else if (outer.body && typeof outer.body === 'object') {
        out.push(outer.body);
      }
    } catch {
      // ignore non-data blocks
    }
  }
  return out;
}

function readGameVersion(html: string): string | null {
  const m = /static\.nanoka\.cc\/zzz\/(\d+\.\d+\.\d+)/.exec(html);
  return m?.[1] ?? null;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const limitArg = args.indexOf('--limit');
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;
  const onlyArg = args.indexOf('--only');
  const only = onlyArg >= 0 ? new Set((args[onlyArg + 1] ?? '').split(',')) : null;

  mkdirSync(OUT, { recursive: true });
  const manifest = loadManifest();

  const save = (name: string, res: FetchResult, html: string, indexes: number[]): void => {
    const allPayloads = extractPayloads(html);
    // Keep only the payload this collector needs. Nanoka embeds the full item
    // table (~1.3 MB) on every page; storing it 67 times would bloat the repo.
    // Payload order is not stable, so the character detail is selected by shape.
    const isCharacterDetail = name.startsWith('character_') && name !== 'character_index';
    const payloads = isCharacterDetail
      ? allPayloads.filter((p) => Boolean(p) && typeof p === 'object' && 'id' in (p as object) && 'stats' in (p as object))
      : indexes.length > 0
        ? indexes.map((i) => allPayloads[i]).filter((p) => p !== undefined)
        : allPayloads;
    if (isCharacterDetail && payloads.length !== 1) {
      throw new Error(`Expected exactly one character detail payload for ${name}, got ${payloads.length}`);
    }
    const gameVersion = readGameVersion(html) ?? manifest.game_version ?? null;
    manifest.game_version = gameVersion;
    const dir = join(OUT, gameVersion ?? 'unknown');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.json`);
    writeFileSync(file, JSON.stringify({ url: res.url, fetched_at: res.fetchedAt, game_version: gameVersion, payloads }, null, 1));
    manifest.entries.push({
      url: res.url,
      status: res.status,
      sha256: res.sha256,
      fetched_at: res.fetchedAt,
      game_version: gameVersion,
      saved_as: `${gameVersion ?? 'unknown'}/${name}.json`,
      payload_indexes: indexes,
    });
    console.log(`saved ${name} (${payloads.length} payloads, ${gameVersion ?? 'unknown'})`);
  };

  const alreadyHave = (name: string): boolean => {
    const dir = join(OUT, manifest.game_version ?? 'unknown');
    return !force && existsSync(join(dir, `${name}.json`));
  };

  try {
    if ((!only || only.has('index')) && !alreadyHave('character_index')) {
      const res = await fetchText(`${BASE}/character`);
      save('character_index', res, res.body, [0]);
      await sleep(1200);
    }
    if ((!only || only.has('equipment')) && !alreadyHave('equipment')) {
      const res = await fetchText(`${BASE}/equipment`);
      save('equipment', res, res.body, [0]);
      await sleep(1200);
    }
    if ((!only || only.has('weapons')) && !alreadyHave('weapons')) {
      const res = await fetchText(`${BASE}/weapon`);
      save('weapons', res, res.body, [0]);
      await sleep(1200);
    }

    const indexDir = join(OUT, manifest.game_version ?? 'unknown');
    const indexFile = join(indexDir, 'character_index.json');
    let roster: Record<string, { code?: string }> = {};
    if (existsSync(indexFile)) {
      const parsed = JSON.parse(readFileSync(indexFile, 'utf8')) as { payloads: Array<Record<string, { code?: string }>> };
      roster = parsed.payloads[0] ?? {};
    }

    const ids = Object.keys(roster).slice(0, Number.isFinite(limit) ? limit : undefined);
    console.log(`characters to collect: ${ids.length}`);
    for (const id of ids) {
      if (alreadyHave(`character_${id}`)) continue;
      try {
        const res = await fetchText(`${BASE}/character/${id}`);
        save(`character_${id}`, res, res.body, [0]);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        manifest.failures.push({ url: `${BASE}/character/${id}`, error: message, at: new Date().toISOString() });
        console.error(`FAILED ${id}: ${message}`);
        if (message.includes('403') || message.includes('429')) {
          console.error('Access blocked. Stopping instead of retrying or evading.');
          break;
        }
      }
      await sleep(1200);
    }
  } finally {
    manifest.collected_at = new Date().toISOString();
    writeFileSync(INDEX_FILE, JSON.stringify(manifest, null, 2));
    const files = existsSync(indexDirSafe()) ? readdirSync(indexDirSafe()).length : 0;
    console.log(`done. files in snapshot: ${files}, failures: ${manifest.failures.length}`);
  }

  function indexDirSafe(): string {
    return join(OUT, manifest.game_version ?? 'unknown');
  }
}

await main();
