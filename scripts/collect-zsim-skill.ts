import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const input = join(root, 'data', 'raw', 'zsim', 'skill.csv');
const outputDir = join(root, 'data', 'normalized');
const output = join(outputDir, 'zsim-skill-motion.json');

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char === '\r') {
      // ignore CR
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const header = rows[0] ?? [];
  return rows.slice(1).filter((r) => r.length === header.length).map((r) => {
    const out: Record<string, string> = {};
    header.forEach((key, index) => {
      out[key] = r[index] ?? '';
    });
    return out;
  });
}

const text = readFileSync(input, 'utf8').replace(/^\uFEFF/, '');
const rows = parseCsv(text);
const motion = rows
  .map((row) => ({
    gameId: Number(row.CID),
    skillTag: row.skill_tag,
    damageRatio: Number(row.damage_ratio),
    ticks: Number(row.ticks),
    swapCancelTicks: Number(row.swap_cancel_ticks || 0),
    hitTimes: row.hit_times,
    energyCost: Number(row.sp_consume || 0),
    energyGain: Number(row.sp_recovery || 0),
    energyThreshold: Number(row.sp_threshold || 0),
    decibelCost: Number(row.adrenaline_consume || 0),
    decibelGain: Number(row.adrenaline_recovery || 0),
    decibelThreshold: Number(row.adrenaline_threshold || 0),
    feverGain: Number(row.fever_recovery || 0),
    maxRepeatTimes: Number(row.max_repeat_times || 1),
    doImmediately: row.do_immediately === 'TRUE',
  }))
  .filter((row) => Number.isFinite(row.gameId) && Number.isFinite(row.damageRatio) && Number.isFinite(row.ticks) && row.ticks >= 0);

mkdirSync(outputDir, { recursive: true });
writeFileSync(output, JSON.stringify(motion, null, 2));
console.log(`zsim motion rows: ${motion.length}`);
