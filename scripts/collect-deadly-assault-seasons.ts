/**
 * Collect seasonal Deadly Assault boss buffs and mechanics.
 *
 * Source: Zenless Zone Zero Fandom wiki (Deadly Assault/<date> pages).
 * Does not bypass access control; uses the public MediaWiki API.
 *
 * Usage: node scripts/collect-deadly-assault-seasons.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchText, sleep } from './lib/http.ts';

const API = 'https://zenless-zone-zero.fandom.com/api.php';
const OUT = join(process.cwd(), 'data', 'normalized', 'deadly-assault-seasons.json');

interface Buff {
  name: string;
  icon: string;
  effect: string;
}

interface Challenge {
  slot: string;
  mode: 'trial' | 'adversity';
  enemy: string;
  level: number | null;
  weakness: string;
  resistance: string;
  mechanics: string[];
  targets: number[];
}

interface Season {
  id: string;
  start: string | null;
  end: string | null;
  version: string | null;
  buffs: Buff[];
  challenges: Challenge[];
}

function clean(text: string): string {
  return text
    .replace(/\{\{Color\|[^|}]+\|([^}]*)\}\}/g, '$1')
    .replace(/\{\{Icon\|[^}]*\}\}/g, '')
    .replace(/'''/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .trim();
}

function parseField(block: string, field: string): string {
  const re = new RegExp(`\\|${field}\\s*=\\s*([\\s\\S]*?)(?=\\n\\||\\n\\}\\})`, 'm');
  const m = block.match(re);
  return m ? m[1]!.trim() : '';
}

function parseMechanics(block: string): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 6; i++) {
    const v = parseField(block, `mechanics${i}`);
    if (v) out.push(clean(v));
  }
  const m = parseField(block, 'mechanics');
  if (m) out.push(clean(m));
  return out;
}

function parseTargets(block: string): number[] {
  const out: number[] = [];
  for (let i = 1; i <= 3; i++) {
    const v = parseField(block, `target${i}`);
    const num = v.match(/(\d[\d,]*)/);
    if (num) out.push(Number(num[1]!.replace(/,/g, '')));
  }
  return out;
}

async function fetchWikitext(title: string): Promise<string> {
  const url = `${API}?action=query&prop=revisions&rvprop=content&format=json&titles=${encodeURIComponent(title)}`;
  const res = await fetchText(url);
  const json = JSON.parse(res.body) as { query: { pages: Record<string, { revisions?: Array<{ '*': string }> }> } };
      const page = Object.values(json.query.pages)[0]!;
    return page?.revisions?.[0]?.['*'] ?? '';
}

async function fetchSpecialEffects(): Promise<Record<string, string>> {
  const text = await fetchWikitext('Module:Special Effect/data');
  const cleaned = text.replace(/--[^\n]*/g, '');
  const map: Record<string, string> = {};
  // parse entries: ['Name'] = { ... eff_1 = "..." ... }
  const entryRegex = /\['([^']+)'\]\s*=\s*\{([\s\S]*?)\n\s*\},/g;
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(cleaned)) !== null) {
    const name = m[1]!;
    const body = m[2]!;
    const effs: string[] = [];
    const effRegex = /eff_(\d+)\s*=\s*"((?:[^"\\]|\\.)*)"/g;
    let em: RegExpExecArray | null;
    while ((em = effRegex.exec(body)) !== null) {
      effs.push(em[2]!.replace(/\\"/g, '"'));
    }
    map[name] = clean(effs.join('\n'));
  }
  return map;
}

function parseSeason(title: string, text: string, specialEffects: Record<string, string>): Season {
  const id = title.replace('Deadly Assault/', '');
  const startMatch = text.match(/time_start\s*=\s*(.+)/);
  const endMatch = text.match(/time_end\s*=\s*(.+)/);
  const versionMatch = text.match(/Version\s*(\d+\.\d+)/);

  // Buffs
  const buffs: Buff[] = [];
  const buffsSection = text.match(/==Buffs==([\s\S]*?)==/)?.[1] ?? '';
  const buffRows = buffsSection.split(/\n\|-\n/);
  for (const row of buffRows) {
    const trimmed = row.trim();
    if (!trimmed || trimmed.startsWith('!')) continue;
    const seMatch = trimmed.match(/\{\{Special Effect\|([^}]+)\}\}/);
    if (seMatch) {
      const seName = seMatch[1]!.split('|')[0]!.trim();
      const iconMatch = trimmed.match(/\{\{Icon\|([^}|]+)/);
      buffs.push({
        name: seName,
        icon: iconMatch ? iconMatch[1]!.trim() : '',
        effect: specialEffects[seName] ?? seName,
      });
      continue;
    }
    const parts = trimmed.split('||');
    if (parts.length >= 3) {
      const iconMatch = parts[0]!.match(/\{\{Icon\|([^}|]+)/);
      const name = clean(parts[1]!);
      const effect = clean(parts.slice(2).join('||'));
      if (!name || !effect) continue;
      buffs.push({ name, icon: iconMatch ? iconMatch[1]!.trim() : '', effect });
    }
  }

  // Challenges
  const challenges: Challenge[] = [];
  const challengesSection = text.match(/==Challenges==([\s\S]*)/)?.[1] ?? text;
  const headingRegex = /===\s*([^=]+?)\s*===/g;
  const headings: Array<{ name: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = headingRegex.exec(challengesSection)) !== null) {
    headings.push({ name: m[1]!.trim(), index: m.index });
  }
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i]!;
    const nextIndex = i + 1 < headings.length ? headings[i + 1]!.index : challengesSection.length;
    const block = challengesSection.slice(h.index, nextIndex);
    const templateMatch = block.match(/\{\{Deadly Assault Stage([\s\S]*?)\}\}/);
    if (!templateMatch) continue;
    const tpl = templateMatch[1]!;
    const slot = h.name;
    const mode: 'trial' | 'adversity' = /adversity/i.test(slot) ? 'adversity' : 'trial';
    challenges.push({
      slot,
      mode,
      enemy: clean(parseField(tpl, 'enemy')),
      level: Number(parseField(tpl, 'enemylv')) || null,
      weakness: clean(parseField(tpl, 'weakness')),
      resistance: clean(parseField(tpl, 'resistance')),
      mechanics: parseMechanics(tpl),
      targets: parseTargets(tpl),
    });
  }

  return {
    id,
    start: startMatch ? startMatch[1]!.trim() : null,
    end: endMatch ? endMatch[1]!.trim() : null,
    version: versionMatch ? versionMatch[1]! : null,
    buffs,
    challenges,
  };
}

async function main(): Promise<void> {
  const specialEffects = await fetchSpecialEffects();
  console.log(`loaded ${Object.keys(specialEffects).length} special effects`);

  const catUrl = `${API}?action=query&list=categorymembers&cmtitle=Category:Deadly_Assault_Events&cmlimit=500&format=json`;
  const catRes = await fetchText(catUrl);
  const catJson = JSON.parse(catRes.body) as { query: { categorymembers: Array<{ title: string }> } };
  const titles = catJson.query.categorymembers.map((e) => e.title).sort();

  const seasons: Season[] = [];
  for (const title of titles) {
    try {
      const text = await fetchWikitext(title);
      const season = parseSeason(title, text, specialEffects);
      seasons.push(season);
      console.log(`collected ${season.id}: ${season.buffs.length} buffs, ${season.challenges.length} challenges`);
      await sleep(400);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`FAILED ${title}: ${message}`);
      if (message.includes('403') || message.includes('429') || message.includes('401')) break;
    }
  }

  mkdirSync(join(process.cwd(), 'data', 'normalized'), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ collected_at: new Date().toISOString(), source: 'https://zenless-zone-zero.fandom.com/wiki/Deadly_Assault', seasons }, null, 2));
  console.log(`wrote ${OUT}: ${seasons.length} seasons`);
}

await main();
