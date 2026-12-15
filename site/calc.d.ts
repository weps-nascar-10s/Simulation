export declare const DEF_CONSTANT: number;
export declare function scoreDamage(
  totalDamage: number,
  bossHp: number,
  bars: any[],
  maxDamageScore: number,
  thresholds: { b: number; a: number; s: number },
): {
  score: number;
  cleared: number;
  partial: number;
  fraction: number;
  bars: number;
  thresholds: { b: number; a: number; s: number };
};
export declare function rankFor(score: number, thresholds: { b: number; a: number; s: number }): string;
export declare function calculate(data: any, input: any): any;