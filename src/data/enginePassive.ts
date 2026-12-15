import type { ElementKey } from '../core/stats.ts';
import type { EffectDefinition, EnginePassive, EnginePassiveLevel } from '../domain/types.ts';
import { stripMarkup } from '../domain/text.ts';

/**
 * Parse the unambiguous, unconditional part of an English W-Engine passive.
 *
 * The source description is reliable text, but turning it into an effect is a
 * mapping. The parser is deliberately strict: it accepts only one-clause
 * sentences such as "Increases ATK by 7.5%." Conditional sentences ("when",
 * "after", "for 8s", "stacking") and action-specific damage bonuses are left
 * out. Every produced effect is marked `estimated`.
 */
export interface EnginePassiveInput {
  engineId: string;
  displayName: string;
  talents: Record<string, { name: string; desc: string }>;
  sourceReference: string;
}

const ELEMENTS: Record<string, ElementKey> = {
  physical: 'physical',
  fire: 'fire',
  ice: 'ice',
  electric: 'electric',
  ether: 'ether',
  wind: 'wind',
  lumina: 'lumina',
};

const CONDITIONAL =
  /\b(when|whenever|upon|after|while|if|for each|each stack|per stack|for\s+\d+(?:\.\d+)?\s*s(?:ec(?:onds?)?)?|stacking|stacks?|can trigger|once every|cooldown|lasts?)\b/i;

function engineConditionTag(sentence: string): string | null {
  const text = sentence.toLowerCase();
  if (/stun/.test(text)) return 'stunned';
  if (/chain/.test(text)) return 'chain';
  if (/ultimate/.test(text)) return 'ultimate';
  if (/ex special/.test(text)) return 'ex';
  if (/dodge/.test(text)) return 'dodge';
  if (/basic attack/.test(text)) return 'basic';
  if (/swap/.test(text)) return 'swap';
  if (/behind/.test(text)) return 'behind';
  if (/hp.*(50|half)|below 50|less than 50/.test(text)) return 'hp_low';
  return null;
}

type TargetStat = EffectDefinition['target_stat'];

/** How a parsed subject turns its number into an effect magnitude. */
type SubjectKind = 'fraction' | 'scalable' | 'flat';

interface SubjectInfo {
  target: 'self' | 'party';
  stat: TargetStat;
  element?: ElementKey;
  kind: SubjectKind;
}

const SUBJECT_STATS: ReadonlyArray<readonly [RegExp, TargetStat, SubjectKind]> = [
  [/^(?:Max\s+)?HP$/i, 'hp', 'scalable'],
  [/^DEF$/i, 'def', 'scalable'],
  [/^ATK$/i, 'atk', 'scalable'],
  [/^Impact$/i, 'impact', 'scalable'],
  [/^CRIT\s+Rate$/i, 'critRate', 'fraction'],
  [/^CRIT\s+DMG$/i, 'critDmg', 'fraction'],
  [/^PEN\s+Ratio$/i, 'penRatio', 'fraction'],
  [/^Anomaly\s+Proficiency$/i, 'anomalyProficiency', 'flat'],
  [/^Anomaly\s+Mastery$/i, 'anomalyMastery', 'flat'],
];

function parseSubject(raw: string): SubjectInfo | null {
  let subject = raw.trim();
  let target: SubjectInfo['target'] = 'self';

  const party = /^all squad members'\s+(.+)$/i.exec(subject);
  if (party) {
    target = 'party';
    subject = party[1]!.trim();
  } else {
    subject = subject.replace(/^the equipper's\s+/i, '').trim();
  }

  if (/^DMG$/i.test(subject)) return { target, stat: 'dmgBonus', kind: 'fraction' };
  const element = /^(Physical|Fire|Ice|Electric|Ether|Wind|Lumina)\s+DMG$/i.exec(subject);
  if (element) {
    return { target, stat: 'dmgBonus', element: ELEMENTS[element[1]!.toLowerCase()]!, kind: 'fraction' };
  }
  for (const [pattern, stat, kind] of SUBJECT_STATS) {
    if (pattern.test(subject)) return { target, stat, kind };
  }
  return null;
}

/** Convert the parsed number. A fraction is stored directly; a scalable stat keeps its operation. */
function toMagnitude(
  info: SubjectInfo,
  value: number,
  isPercent: boolean,
): { magnitude: number; operation: 'flat' | 'percent' } | null {
  if (info.kind === 'fraction') {
    return isPercent ? { magnitude: value / 100, operation: 'flat' } : null;
  }
  if (info.kind === 'flat') {
    return isPercent ? null : { magnitude: value, operation: 'flat' };
  }
  return isPercent
    ? { magnitude: value / 100, operation: 'percent' }
    : { magnitude: value, operation: 'flat' };
}

function makeEffect(
  info: SubjectInfo,
  value: number,
  isPercent: boolean,
  input: EnginePassiveInput,
  refinement: number,
  index: number,
  condition: string | null = null,
): EffectDefinition | null {
  const scaled = toMagnitude(info, value, isPercent);
  if (!scaled || scaled.magnitude <= 0) return null;

  return {
    effect_id: `${input.engineId}:passive:r${refinement}:${index}`,
    display_name: `${input.displayName} (R${refinement})`,
    source_type: 'engine',
    source_id: input.engineId,
    effect_type: 'buff',
    target_stat: info.stat,
    ...(info.element ? { target_element: info.element } : {}),
    magnitude: scaled.magnitude,
    operation: scaled.operation,
    target: info.target,
    trigger: 'always',
    condition,
    duration_sec: null,
    max_stacks: 1,
    stack_rule: 'none',
    refresh_rule: 'none',
    priority: 10,
    source_reference: input.sourceReference,
    verification_status: 'estimated',
  };
}

const INCREASES = /^Increases\s+(.+?)\s+by\s+(\d+(?:\.\d+)?)(%?)[.!]?$/i;
const STAT_INCREASES = /^(.+?)\s+(?:increases|is increased)\s+by\s+(\d+(?:\.\d+)?)(%?)[.!]?$/i;

function parseEffects(input: EnginePassiveInput, refinement: number, description: string): EffectDefinition[] {
  const effects: EffectDefinition[] = [];

  for (const sentence of description.split(/(?<=[.!?])\s+/)) {
    const conditional = CONDITIONAL.test(sentence);
    const condition = conditional ? engineConditionTag(sentence) : null;
    if (conditional && condition === null) continue;
    // Some passives put two unconditional clauses in one sentence:
    // "CRIT Rate increases by 25%, and Electric DMG increases by 15%."
    for (const rawClause of sentence.split(/,\s+and\s+/i)) {
      const clause = rawClause.trim();
      const match = INCREASES.exec(clause) ?? STAT_INCREASES.exec(clause);
      if (!match) continue;

      const info = parseSubject(match[1]!);
      if (!info) continue;
      const effect = makeEffect(info, Number(match[2]), match[3] === '%', input, refinement, effects.length, condition);
      if (effect) effects.push(effect);
    }
  }

  return effects;
}

export function parseEnginePassive(input: EnginePassiveInput): EnginePassive | null {
  const entries = Object.entries(input.talents)
    .filter(([key, value]) => /^\d+$/.test(key) && Boolean(value.desc))
    .sort(([a], [b]) => Number(a) - Number(b));
  if (entries.length === 0) return null;

  const levels: EnginePassiveLevel[] = entries.map(([key, value]) => {
    const description = stripMarkup(value.desc).replace(/\s+/g, ' ').trim();
    const refinement = Number(key);
    return {
      refinement,
      description,
      effects: parseEffects(input, refinement, description),
    };
  });

  return {
    name: stripMarkup(entries[0]![1].name) || 'Passive',
    levels,
  };
}
