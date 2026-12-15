/**
 * Local web UI server.
 *
 * Dependency-free HTTP server on Node 24. It serves the static UI in `web/`
 * and two JSON endpoints:
 *   GET  /api/options   -> presets, enemies, policies, level range, metadata
 *   POST /api/simulate  -> run one simulation with the shared runner
 *
 * Usage: node scripts/serve.ts [--port 3000]   (or PORT env var)
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { runSimulation, type PolicyName } from '../src/sim/run.ts';
import { findBossDef, runAssaultEstimate, type AssaultManualStats } from '../src/sim/assault.ts';
import { resolvePartySnapshot } from '../src/calc/preset.ts';
import { skillRotationPercent } from '../src/calc/skills.ts';
import type { PartyPreset } from '../src/domain/types.ts';
import type { ElementKey } from '../src/core/stats.ts';

const ROOT = process.cwd();
const WEB_ROOT = resolve(ROOT, 'web');
const PRESET_DIR = join(ROOT, 'data', 'presets');

const dataset = loadDataset();
const index = indexDataset(dataset);

interface PresetEntry {
  file: string;
  id: string;
  name: string;
  preset: PartyPreset;
  characters: Array<{
    index: number;
    id: string;
    name: string;
    element: ElementKey;
    level: number;
    atk: number;
    critRate: number;
    critDmg: number;
    penRatio: number;
    penFlat: number;
    anomalyMastery: number;
    skillMoves: Array<{
      id: string;
      name: string;
      slot: string;
      basePercent: number;
      growthPercent: number;
      maxLevel: number;
    }>;
  }>;
}

function loadPresets(): PresetEntry[] {
  if (!existsSync(PRESET_DIR)) return [];
  const out: PresetEntry[] = [];
  for (const file of readdirSync(PRESET_DIR).filter((f) => f.endsWith('.json')).sort()) {
    try {
      const preset = JSON.parse(readFileSync(join(PRESET_DIR, file), 'utf8')) as PartyPreset;
      if (!preset || !Array.isArray(preset.characters)) continue;
      let characters: PresetEntry['characters'] = [];
      try {
        const snapshot = resolvePartySnapshot(index, preset);
        characters = snapshot.characters.map((c, i) => ({
          index: i,
          id: c.characterId,
          name: c.characterName,
          element: c.element,
          level: c.level,
          atk: c.townStats.atk,
          critRate: c.townStats.critRate,
          critDmg: c.townStats.critDmg,
          penRatio: c.townStats.penRatio,
          penFlat: c.townStats.penFlat,
          anomalyMastery: c.townStats.anomalyMastery,
          skillMoves: (index.characters.get(c.characterId)?.skillMoves ?? []).map((move) => ({
            id: move.id,
            name: move.name,
            slot: move.slot,
            basePercent: move.basePercent,
            growthPercent: move.growthPercent,
            maxLevel: move.maxLevel,
          })),
        }));
      } catch {
        // Invalid presets stay selectable for the battle endpoint to report.
      }
      out.push({ file, id: preset.id ?? file, name: preset.name ?? file, preset, characters });
    } catch {
      // ignore invalid preset files; the CLI and build report them separately
    }
  }
  return out;
}

const presets = loadPresets();

function levelRange(): { min: number; max: number } {
  let max = 100;
  for (const enemy of dataset.enemies) {
    const lengths = [
      enemy.curves.hp.values.length,
      enemy.curves.attack.values.length,
      enemy.curves.defence.values.length,
      enemy.curves.stun.values.length,
    ];
    max = Math.min(max, ...lengths);
  }
  return { min: 1, max: Math.max(1, max) };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    size += buf.length;
    if (size > 1_000_000) throw new Error('Request body is too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Request body is not valid JSON');
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function serveStatic(pathname: string, res: ServerResponse): boolean {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = resolve(WEB_ROOT, relative);
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + sep)) return false;
  if (!existsSync(file)) return false;
  const type = MIME[extname(file)];
  if (!type) return false;
  const body = readFileSync(file);
  res.writeHead(200, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-cache' });
  res.end(body);
  return true;
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/api/options') {
    sendJson(res, 200, {
      meta: {
        gameVersion: dataset.manifest.game_version,
        datasetVersion: dataset.manifest.dataset_version,
        characters: dataset.characters.length,
        engines: dataset.engines.length,
        enemies: dataset.enemies.length,
        actionsAreFixtures: true,
        scoresVerified: false,
        assaultSeasons: dataset.assault.seasons.length,
        skillMoves: dataset.characters.reduce((sum, c) => sum + c.skillMoves.length, 0),
      },
      levelRange: levelRange(),
      assault: {
        seasons: dataset.assault.seasons.map((season) => ({
          ...season,
          bosses: season.bosses.map((boss) => ({
            ...boss,
            def: findBossDef(index, boss.name)?.def ?? null,
          })),
        })),
        thresholds: dataset.assault.score.thresholds,
        adversityThresholds: dataset.assault.score.adversity_thresholds,
        maxDamageScore: dataset.assault.score.max_damage_score,
        formula: dataset.assault.formula,
        sources: dataset.assault.sources,
      },
      presets: presets.map((p) => ({ file: p.file, id: p.id, name: p.name, characters: p.characters })),
      policies: [
        { id: 'scripted', name: 'Scripted rotation' },
        { id: 'greedy', name: 'Greedy DPS' },
      ],
      enemies: dataset.enemies.map((e) => ({
        id: e.id,
        gameId: e.gameId,
        name: e.name,
        ko: e.names.ko ?? null,
        rarity: e.rarity,
        category: e.category,
        weakness: e.weakness,
      })),
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/assault') {
    try {
      const body = (await readJsonBody(req)) as Record<string, unknown>;
      const manualRaw = body.manualStats;
      let manualStats: AssaultManualStats | undefined;
      if (manualRaw && typeof manualRaw === 'object') {
        const m = manualRaw as Record<string, unknown>;
        manualStats = {
          atk: Number(m.atk),
          critRate: Number(m.critRate),
          critDmg: Number(m.critDmg),
          dmgBonus: Number(m.dmgBonus),
          penRatio: Number(m.penRatio),
          penFlat: Number(m.penFlat),
          anomalyMastery: Number(m.anomalyMastery),
          resPen: Number(m.resPen),
          defReduction: Number(m.defReduction),
          stunDmgBonus: Number(m.stunDmgBonus),
          element: String(m.element ?? 'physical') as ElementKey,
          level: Number(m.level ?? 60),
        };
      }

      let preset: PartyPreset | null = null;
      if (!manualStats) {
        const presetFile = String(body.presetFile ?? '');
        const entry = presets.find((p) => p.file === presetFile);
        if (!entry) throw new Error(`Unknown preset file: ${presetFile}`);
        preset = entry.preset;
      }

      let skillCoefficient = Number(body.skillCoefficient ?? 3850);
      let skillMove: { id: string; name: string; level: number; uses: number } | null = null;
      const moveRaw = body.skillMove;
      if (!manualStats && moveRaw && typeof moveRaw === 'object') {
        const characterIndex = Number(body.characterIndex ?? 0);
        const presetCharacter = preset?.characters[characterIndex];
        const record = presetCharacter ? index.characters.get(presetCharacter.characterId) : undefined;
        const moveId = String((moveRaw as Record<string, unknown>).id ?? '');
        const move = record?.skillMoves.find((entry) => entry.id === moveId);
        if (!move) throw new Error(`Unknown skill move: ${moveId}`);
        const level = Number((moveRaw as Record<string, unknown>).level ?? 12);
        const uses = Number((moveRaw as Record<string, unknown>).uses ?? 1);
        if (!Number.isInteger(level) || level < 1 || level > move.maxLevel) {
          throw new Error(`Skill level must be an integer from 1 to ${move.maxLevel}`);
        }
        if (!Number.isFinite(uses) || uses <= 0) throw new Error('Skill uses must be positive');
        skillCoefficient = skillRotationPercent(move, level, uses);
        skillMove = { id: move.id, name: move.name, level, uses };
      }

      const output = runAssaultEstimate(index, preset ?? presets[0]?.preset ?? { id: 'empty', name: 'Empty', characters: [] }, {
        season: Number(body.season),
        bossIndex: Number(body.bossIndex ?? 0),
        characterIndex: Number(body.characterIndex ?? 0),
        skillCoefficient,
        skillMove,
        rotationTime: Number(body.rotationTime ?? 20),
        timeLimit: Number(body.timeLimit ?? 180),
        stunUptime: Number(body.stunUptime ?? 0),
        anomalyCoefficient: Number(body.anomalyCoefficient ?? 0),
        enemyDef: body.enemyDef === undefined ? undefined : Number(body.enemyDef),
        resistance: Number(body.resistance ?? 0),
        mechanicScore: Number(body.mechanicScore ?? 0),
        manualStats,
      });
      sendJson(res, 200, output);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/simulate') {
    try {
      const body = (await readJsonBody(req)) as Record<string, unknown>;
      const presetFile = String(body.presetFile ?? '');
      const entry = presets.find((p) => p.file === presetFile);
      if (!entry) throw new Error(`Unknown preset file: ${presetFile}`);
      const policy = String(body.policy ?? 'scripted');
      if (policy !== 'scripted' && policy !== 'greedy') throw new Error(`Unknown policy: ${policy}`);
      const output = runSimulation(index, entry.preset, {
        enemy: String(body.enemy ?? '10000'),
        level: Number(body.level ?? 60),
        timeLimit: Number(body.timeLimit ?? 120),
        policy: policy as PolicyName,
        maxActions: body.maxActions === undefined ? 200 : Number(body.maxActions),
      });
      sendJson(res, 200, output);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (req.method === 'GET' && serveStatic(url.pathname, res)) return;

  if (req.method === 'GET') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, POST' });
  res.end('Method not allowed');
}

const portArgIndex = process.argv.indexOf('--port');
const port = Number(process.env.PORT ?? (portArgIndex >= 0 ? process.argv[portArgIndex + 1] : 3000)) || 3000;
const host = process.env.HOST ?? '0.0.0.0';

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
  });
});

server.listen(port, host, () => {
  console.log(`ZZZ Combat Simulator UI: http://localhost:${port}`);
  console.log(`Data: ${dataset.enemies.length} enemies, ${dataset.characters.length} characters, ${presets.length} presets`);
});
