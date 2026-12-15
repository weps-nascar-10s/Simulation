import type { AssaultData } from '../domain/assault.ts';
import type { AssaultOutput } from '../sim/assault.ts';
import type { PartyPreset } from '../domain/types.ts';
import type { DatasetIndex } from '../data/dataset.ts';
import type { AssaultOptions } from '../sim/assault.ts';
import { runAssaultEstimate } from '../sim/assault.ts';
import { scoreAssaultDamage, rankForScore } from '../score/assault.ts';

export interface PartyAssaultSummary {
  perRotation: number;
  totalDamage: number;
  dps: number;
  damageScore: number;
  totalScore: number;
  rank: ReturnType<typeof rankForScore>;
  thresholds: { b: number; a: number; s: number };
}

export function runPartyAssaultEstimate(
  index: DatasetIndex,
  preset: PartyPreset,
  optionsList: AssaultOptions[],
): { outputs: AssaultOutput[]; summary: PartyAssaultSummary } {
  if (optionsList.length !== 3) throw new Error('Party estimate requires 3 option sets');
  const outputs = optionsList.map((options, characterIndex) =>
    runAssaultEstimate(index, preset, { ...options, characterIndex }),
  );
  const perRotation = outputs.reduce((sum, output) => sum + output.damage.perRotation, 0);
  const totalDamage = outputs.reduce((sum, output) => sum + output.damage.total, 0);
  const timeLimit = outputs[0]!.input.timeLimit;
  const dps = timeLimit > 0 ? totalDamage / timeLimit : 0;
  const bossHp = outputs[0]!.boss.hp;
  const thresholds = outputs[0]!.score.thresholds;
  const data: AssaultData = index.assault;
  const damageScore = scoreAssaultDamage(totalDamage, bossHp, data, thresholds);
  const mechanicScore = outputs.reduce((sum, output) => sum + output.score.mechanicScore, 0);
  const totalScore = Math.min(data.score.max_damage_score, damageScore.score + Math.round(mechanicScore));
  return {
    outputs,
    summary: {
      perRotation,
      totalDamage,
      dps,
      damageScore: damageScore.score,
      totalScore,
      rank: rankForScore(totalScore, thresholds),
      thresholds,
    },
  };
}
