export const DEF_CONSTANT = 794;

export function scoreDamage(totalDamage, bossHp, bars, maxDamageScore, thresholds) {
  const fraction = bossHp > 0 ? Math.max(0, totalDamage) / bossHp : 0;
  let score = 0;
  let cleared = 0;
  let partial = 0;
  let previous = 0;
  for (const bar of bars) {
    if (fraction >= bar.cumulativeHpFraction) {
      score += bar.points;
      cleared += 1;
      previous = bar.cumulativeHpFraction;
      continue;
    }
    if (fraction > previous) {
      const span = bar.cumulativeHpFraction - previous;
      partial = span > 0 ? (fraction - previous) / span : 0;
      score += bar.points * partial;
    }
    break;
  }
  const rounded = Math.max(0, Math.min(maxDamageScore, Math.round(score)));
  return {
    score: rounded,
    cleared,
    partial,
    fraction,
    bars: bars.length,
    thresholds,
  };
}

export function rankFor(score, thresholds) {
  if (score >= thresholds.s) return 'S';
  if (score >= thresholds.a) return 'A';
  if (score >= thresholds.b) return 'B';
  return '없음';
}

export function calculate(data, input) {
  const boss = input.boss;
  const character = input.character;
  const coefficient = input.skillCoefficient;
  const rotation = input.rotation;
  const time = input.time;
  const stunUptime = input.stunUptime;
  const anomalyCoefficient = input.anomalyCoefficient;
  const enemyDef = input.enemyDef;
  const resistance = input.resistance;
  const mechanic = input.mechanic;
  const mode = input.mode === 'adversity' ? 'adversity' : 'trial';

  const thresholds = mode === 'adversity'
    ? (data.score.adversityThresholds || data.score.thresholds)
    : data.score.thresholds;

  const defMultiplier = DEF_CONSTANT / (
    DEF_CONSTANT + Math.max(0, enemyDef * (1 - character.defReduction) * (1 - character.penRatio) - character.penFlat)
  );
  const critMultiplier = 1 + Math.min(Math.max(character.critRate, 0), 1) * Math.max(character.critDmg, 0);
  const resMultiplier = Math.max(0, 1 + character.resPen - resistance);
  const stunMultiplier = 1 + (0.5 + character.stunDmgBonus) * stunUptime;
  const baseDamage = character.atk * (coefficient / 100);
  const directDamage = baseDamage * defMultiplier * (1 + character.dmgBonus) * critMultiplier * resMultiplier * stunMultiplier;
  const anomalyDamage = anomalyCoefficient > 0
    ? character.atk * (anomalyCoefficient / 100) * (character.anomalyMastery / 100)
      * (1 + (character.level - 1) / 59) * 1.15
      * defMultiplier * resMultiplier * stunMultiplier
    : 0;
  const perRotation = directDamage + anomalyDamage;
  const rotations = time / rotation;
  const total = perRotation * rotations;
  const scored = scoreDamage(total, boss.hp, data.score.bars, data.score.maxDamageScore, thresholds);
  const damageScore = scored.score;
  const totalScore = Math.min(data.score.maxDamageScore, damageScore + Math.round(mechanic));
  const rank = rankFor(totalScore, thresholds);

  return {
    mode,
    boss,
    character,
    skillCoefficient: coefficient,
    rotation,
    time,
    stunUptime,
    anomalyCoefficient,
    enemyDef,
    resistance,
    mechanic,
    defMultiplier,
    critMultiplier,
    resMultiplier,
    stunMultiplier,
    directDamage,
    anomalyDamage,
    perRotation,
    rotations,
    total,
    dps: total / time,
    damageScore,
    totalScore,
    rank,
    scored,
    thresholds,
  };
}