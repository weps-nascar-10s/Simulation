import type { CharacterSkillMove } from '../domain/types.ts';

export interface SkillFormulaParam {
  main?: number;
  growth?: number;
  damage_percentage?: number;
  damage_percentage_growth?: number;
}

/** Evaluate a Nanoka skill formula such as `{Skill:1031001} + {{Skill:1031002}/3}*3`. */
export function evaluateSkillFormula(
  desc: string | undefined,
  params: Record<string, SkillFormulaParam>,
  level: number,
): number | null {
  if (!desc || !desc.includes('Skill:') || desc.includes('CAL:')) return null;
  let expression = desc.replace(/\{Skill:(\d+),\s*Prop:\d+\}/g, (_match, id: string) => {
    const param = params[id];
    if (!param) return 'NaN';
    const base = param.damage_percentage ?? param.main;
    const growth = param.damage_percentage_growth ?? param.growth ?? 0;
    if (base === undefined || !Number.isFinite(base) || !Number.isFinite(growth)) return 'NaN';
    return `(${base + growth * (level - 1)})`;
  });
  if (expression.includes('NaN') || expression.includes('%')) return null;
  expression = expression.replace(/[{}]/g, (char) => (char === '{' ? '(' : ')')).replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(expression)) return null;
  try {
    const value = evaluateArithmetic(expression);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function evaluateArithmetic(expression: string): number {
  let index = 0;
  const parseExpression = (): number => {
    let value = parseTerm();
    while (expression[index] === '+' || expression[index] === '-') {
      const operator = expression[index++]!;
      const right = parseTerm();
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };
  const parseTerm = (): number => {
    let value = parseFactor();
    while (expression[index] === '*' || expression[index] === '/') {
      const operator = expression[index++]!;
      const right = parseFactor();
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  };
  const parseFactor = (): number => {
    if (expression[index] === '(') {
      index += 1;
      const value = parseExpression();
      if (expression[index] !== ')') throw new Error('Unbalanced parentheses');
      index += 1;
      return value;
    }
    if (expression[index] === '-') {
      index += 1;
      return -parseFactor();
    }
    const start = index;
    while (index < expression.length && /[0-9.]/.test(expression[index]!)) index += 1;
    if (start === index) throw new Error('Expected a number');
    const value = Number(expression.slice(start, index));
    if (!Number.isFinite(value)) throw new Error('Invalid number');
    return value;
  };
  const value = parseExpression();
  if (index !== expression.length) throw new Error('Unexpected token');
  return value;
}

/** Total damage multiplier of one move at a skill level, in percent of ATK. */
export function skillMovePercent(move: CharacterSkillMove, level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > move.maxLevel) {
    throw new Error(`Skill level must be an integer from 1 to ${move.maxLevel}`);
  }
  return move.basePercent + move.growthPercent * (level - 1);
}

/** Total damage multiplier for a rotation that uses the move `uses` times. */
export function skillRotationPercent(move: CharacterSkillMove, level: number, uses = 1): number {
  if (!Number.isFinite(uses) || uses <= 0) throw new Error('Skill uses must be positive');
  return skillMovePercent(move, level) * uses;
}

/** Find a move by id, exact name, or case-insensitive name substring. */
export function findSkillMove(moves: CharacterSkillMove[], query: string): CharacterSkillMove | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  return (
    moves.find((move) => move.id.toLowerCase() === needle) ??
    moves.find((move) => move.name.toLowerCase() === needle) ??
    moves.find((move) => move.name.toLowerCase().includes(needle)) ??
    null
  );
}
