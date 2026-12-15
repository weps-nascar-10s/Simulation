import type { StatKey } from '../core/stats.ts';

export type ModifierOperation = 'flat' | 'percent';

export interface ModifierSource {
  kind: 'character' | 'engine' | 'disc' | 'set' | 'manual' | 'combat';
  id: string;
  label: string;
}

export interface StatModifier {
  stat: StatKey;
  operation: ModifierOperation;
  value: number;
  source: ModifierSource;
}

export interface StatContribution extends StatModifier {
  applied: number;
}

export function modifier(
  stat: StatKey,
  operation: ModifierOperation,
  value: number,
  source: ModifierSource,
): StatModifier {
  return { stat, operation, value, source };
}
