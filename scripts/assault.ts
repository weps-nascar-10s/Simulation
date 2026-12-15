/**
 * Deadly Assault (강습전) score estimator.
 *
 * Usage:
 *   node scripts/assault.ts --list-seasons
 *   node scripts/assault.ts --list-skills [--character INDEX|NAME]
 *   node scripts/assault.ts [--season N] [--boss INDEX|NAME] [--preset FILE]
 *                           [--character INDEX|NAME] [--skill 3850]
 *                           [--skill-move NAME|ID] [--skill-level 12] [--skill-uses 1]
 *                           [--rotation 20] [--time 180] [--stun-uptime 0] [--anomaly 0]
 *                           [--enemy-def 952.8] [--resistance 0] [--mechanic 0] [--json]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { indexDataset, loadDataset } from '../src/data/dataset.ts';
import { runAssaultEstimate, type AssaultManualStats } from '../src/sim/assault.ts';
import { findSkillMove, skillMovePercent, skillRotationPercent } from '../src/calc/skills.ts';
import type { PartyPreset } from '../src/domain/types.ts';
import type { ElementKey } from '../src/core/stats.ts';

const HELP = `Usage:
  node scripts/assault.ts --list-seasons
  node scripts/assault.ts [options]

Options:
  --season N          Deadly Assault season (default: latest)
  --boss INDEX|NAME   Boss index inside the season or name substring (default: 0)
  --preset FILE       Party preset JSON (default: data/presets/example_party.json)
  --character INDEX|NAME  Dealer index 0-2 or name substring (default: 0)
  --skill PERCENT     Total skill coefficient, e.g. 3850 (default: 3850)
  --skill-move NAME|ID  Use a character move's multiplier instead of --skill
  --skill-level N     Skill level for --skill-move, 1-16 (default: 12)
  --skill-uses N      Uses of the move in one rotation (default: 1)
  --list-skills       List the selected character's damage moves and exit
  --rotation SEC      Seconds for one rotation (default: 20)
  --time SEC          Fight timer (default: 180)
  --stun-uptime 0..1  Share of the rotation spent on a stunned enemy (default: 0)
  --anomaly PERCENT   Optional anomaly trigger coefficient, e.g. 6.35 (default: 0)
  --enemy-def N       Enemy DEF (default: auto from Nanoka enemy record, else 952.8)
  --resistance N      Element resistance, e.g. -0.2 for a 20% weakness (default: 0)
  --mechanic N        Extra mechanic score (default: 0)

Manual stat mode (any of these switches it on):
  --atk N             Combat ATK (default: 5449.8)
  --crit-rate N       CRIT Rate as a fraction (default: 1.0)
  --crit-dmg N        CRIT DMG as a fraction (default: 2.934)
  --dmg-bonus N       Total DMG bonus as a fraction (default: 1.98)
  --pen-ratio N       PEN Ratio as a fraction (default: 0)
  --pen-flat N        Flat PEN (default: 36)
  --anomaly-mastery N Anomaly Mastery (default: 0)
  --res-pen N         Resistance shred as a fraction (default: 0.35)
  --def-reduction N   Enemy DEF reduction as a fraction (default: 0.41)
  --stun-dmg-bonus N  Extra stun multiplier (default: 0.6)
  --element NAME      physical, fire, ice, electric, ether, wind, lumina (default: physical)

  --json              Print JSON
  --help              Show this help

Skill coefficient and rotation time are user inputs. The score table is the
public 29-bar Deadly Assault table. This is an estimate, not a combat log.`;

function parseArgs(argv: string[]): Map<string, string | boolean> {
  const out = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'json' || key === 'help' || key === 'list-seasons' || key === 'list-skills') {
      out.set(key, true);
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for --${key}`);
    out.set(key, value);
    i += 1;
  }
  return out;
}

function numberArg(args: Map<string, string | boolean>, key: string, fallback: number): number {
  const raw = args.get(key);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`--${key} must be a number`);
  return value;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.has('help')) {
    console.log(HELP);
    return;
  }

  const dataset = loadDataset();
  const index = indexDataset(dataset);

  if (args.has('list-seasons')) {
    for (const season of index.assault.seasons) {
      console.log(`Season ${season.season}`);
      season.bosses.forEach((boss, i) => console.log(`  [${i}] ${boss.name}  HP ${boss.hp.toLocaleString('en-US')}`));
    }
    return;
  }

  const presetPath = String(args.get('preset') ?? join('data', 'presets', 'example_party.json'));
  const preset = JSON.parse(readFileSync(presetPath, 'utf8')) as PartyPreset;
  const characterRaw = String(args.get('character') ?? '0');
  let characterIndex = Number(characterRaw);
  if (!Number.isInteger(characterIndex)) {
    const needle = characterRaw.trim().toLowerCase();
    characterIndex = preset.characters.findIndex((c) => c.characterId.toLowerCase().includes(needle));
    if (characterIndex < 0) throw new Error(`Unknown character "${characterRaw}" in the preset`);
  }
  if (characterIndex < 0 || characterIndex > 2) throw new Error('Character index must be 0, 1 or 2');
  const characterRecord = index.characters.get(preset.characters[characterIndex]!.characterId);
  if (!characterRecord) throw new Error(`Character ${preset.characters[characterIndex]!.characterId} is not in the dataset`);

  if (args.has('list-skills')) {
    console.log(`${characterRecord.names.en} (${characterRecord.id})`);
    if (characterRecord.skillMoves.length === 0) console.log('  No damage moves in the dataset');
    for (const move of characterRecord.skillMoves) {
      console.log(`  ${move.id}  [${move.slot}] ${move.name}  Lv.12 ${skillMovePercent(move, 12).toFixed(1)}%`);
    }
    return;
  }

  const latestSeason = index.assault.seasons.at(-1)?.season;
  if (!latestSeason) throw new Error('Assault season data is empty');
  const season = numberArg(args, 'season', latestSeason);
  const seasonData = index.assault.seasons.find((entry) => entry.season === season);
  if (!seasonData) throw new Error(`Unknown season ${season}. Use --list-seasons.`);

  const bossRaw = String(args.get('boss') ?? '0');
  let bossIndex = Number(bossRaw);
  if (!Number.isInteger(bossIndex)) {
    const needle = bossRaw.trim().toLowerCase();
    bossIndex = seasonData.bosses.findIndex((boss) => boss.name.toLowerCase().includes(needle));
    if (bossIndex < 0) throw new Error(`Unknown boss "${bossRaw}" in season ${season}`);
  }
  if (bossIndex < 0 || bossIndex >= seasonData.bosses.length) {
    throw new Error(`Boss index out of range (0-${seasonData.bosses.length - 1})`);
  }

  const skillMoveRaw = args.get('skill-move');
  let skillCoefficient = numberArg(args, 'skill', 3850);
  let skillMove: { id: string; name: string; level: number; uses: number } | null = null;
  if (skillMoveRaw !== undefined) {
    if (args.has('skill')) throw new Error('Use either --skill or --skill-move, not both');
    const move = findSkillMove(characterRecord.skillMoves, String(skillMoveRaw));
    if (!move) throw new Error(`Unknown skill move "${skillMoveRaw}". Use --list-skills.`);
    const level = numberArg(args, 'skill-level', 12);
    if (!Number.isInteger(level) || level < 1 || level > move.maxLevel) {
      throw new Error(`--skill-level must be an integer from 1 to ${move.maxLevel}`);
    }
    const uses = numberArg(args, 'skill-uses', 1);
    if (!Number.isFinite(uses) || uses <= 0) throw new Error('--skill-uses must be positive');
    skillCoefficient = skillRotationPercent(move, level, uses);
    skillMove = { id: move.id, name: move.name, level, uses };
  } else if (args.has('skill-level') || args.has('skill-uses')) {
    throw new Error('--skill-level and --skill-uses require --skill-move');
  }

  const manualKeys = ['atk', 'crit-rate', 'crit-dmg', 'dmg-bonus', 'pen-ratio', 'pen-flat', 'anomaly-mastery', 'res-pen', 'def-reduction', 'stun-dmg-bonus', 'element'];
  const manual = manualKeys.some((key) => args.has(key));
  const manualStats: AssaultManualStats | undefined = manual
    ? {
        atk: numberArg(args, 'atk', 5449.8),
        critRate: numberArg(args, 'crit-rate', 1),
        critDmg: numberArg(args, 'crit-dmg', 2.934),
        dmgBonus: numberArg(args, 'dmg-bonus', 1.98),
        penRatio: numberArg(args, 'pen-ratio', 0),
        penFlat: numberArg(args, 'pen-flat', 36),
        anomalyMastery: numberArg(args, 'anomaly-mastery', 0),
        resPen: numberArg(args, 'res-pen', 0.35),
        defReduction: numberArg(args, 'def-reduction', 0.41),
        stunDmgBonus: numberArg(args, 'stun-dmg-bonus', 0.6),
        element: String(args.get('element') ?? 'physical') as ElementKey,
        level: 60,
      }
    : undefined;

  const output = runAssaultEstimate(index, preset, {
    season,
    bossIndex,
    characterIndex,
    skillCoefficient,
    skillMove,
    rotationTime: numberArg(args, 'rotation', 20),
    timeLimit: numberArg(args, 'time', 180),
    stunUptime: numberArg(args, 'stun-uptime', manual ? 1 : 0),
    anomalyCoefficient: numberArg(args, 'anomaly', 0),
    enemyDef: args.has('enemy-def') ? numberArg(args, 'enemy-def', 952.8) : undefined,
    resistance: numberArg(args, 'resistance', 0),
    mechanicScore: numberArg(args, 'mechanic', 0),
    manualStats,
    mode: (String(args.get('mode') ?? 'trial') as 'trial' | 'adversity'),
  });

  if (args.has('json')) {
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  const fmt = (value: number, digits = 0) =>
    value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

  console.log(`Deadly Assault season ${output.season} / ${output.boss.name}`);
  console.log(`  Boss HP: ${fmt(output.boss.hp)} | DEF ${fmt(output.boss.def, 1)} (${output.boss.defSource})`);
  console.log(`  Dealer: ${output.character.name} (${output.character.element}) Lv.${output.character.level}`);
  console.log(
    `  ATK ${fmt(output.character.atk, 1)} | CRIT ${pct(output.character.critRate)} / ${pct(output.character.critDmg)} | PEN ${pct(output.character.penRatio)} + ${fmt(output.character.penFlat, 0)} | Mastery ${fmt(output.character.anomalyMastery, 0)}`,
  );
  console.log(
    `  Input: skill ${fmt(output.input.skillCoefficient, 1)}% | rotation ${fmt(output.input.rotationTime, 1)}s | stun uptime ${pct(output.input.stunUptime)} | anomaly ${fmt(output.input.anomalyCoefficient, 2)}%`,
  );
  if (output.input.skillMove) {
    console.log(
      `  Move: ${output.input.skillMove.name} Lv.${output.input.skillMove.level} × ${output.input.skillMove.uses} (${output.input.skillMove.id})`,
    );
  }
  console.log(
    `  Damage: ${fmt(output.damage.perRotation)} per rotation | ${fmt(output.damage.total)} total | DPS ${fmt(output.damage.dps)}`,
  );
  console.log(
    `  Score: ${fmt(output.score.totalScore)} (damage ${fmt(output.score.damageScore)} + mechanic ${fmt(output.score.mechanicScore)}) | rank ${output.score.rank} | bars ${output.score.barsCleared}/29`,
  );
  console.log(
    `  Breakdown: DEF ${output.damage.breakdown.defMultiplier.toFixed(4)} | DMG ${output.damage.breakdown.dmgBonus.toFixed(4)} | CRIT ${output.damage.breakdown.critMultiplier.toFixed(4)} | RES ${output.damage.breakdown.resMultiplier.toFixed(4)} | STUN ${output.damage.breakdown.stunMultiplier.toFixed(4)}`,
  );
  for (const assumption of output.assumptions) console.log(`  ! ${assumption}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
