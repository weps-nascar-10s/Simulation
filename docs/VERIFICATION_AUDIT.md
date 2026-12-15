# Verification audit

## Scope
This calculator estimates Deadly Assault damage and score from public community data. It does not claim official game formulas.

## Verified calculations
- Score uses the public 29-bar HP table. Damage score is capped at 60,000.
- Trial and Adversity modes use their own thresholds.
- DEF uses constant 794.
- Penetration, DEF reduction, resistance penetration, and stun multiplier are applied in damage.
- Skill levels 1-16 are supported. Levels above 12 are Mindscape Cinema levels.
- Boss DEF uses 21 Nanoka enemy aliases at Lv.70. Other bosses fall back to 952.8.
- ZSim skill ticks are used as motion time. Zero ticks means time stop.
- Additional Ability text is collected from Nanoka raw data and parsed into clauses.
- Party composition activates Additional Abilities through `src/calc/party.ts`.
- `npm run typecheck` passes.
- `npm test` passes.

## Information that is recorded but not fully applied
- ZenlessData ability config has `FrameCountHigh`, `FrameCountLow`, and `Duration`, but no complete skill duration mapping was derived.
- ZzzCloudTeam `耗时` values are mostly unavailable in cache.
- Additional Ability conditions are classified, but runtime conditions such as enemy stunned, behind target, or faction are not simulated.
- Season boss buffs and mechanics are stored in `data/normalized/deadly-assault-seasons.json`, but not all are converted into combat modifiers.
- Energy, decibel, swap timing, and rotation constraints are not modeled.
- Skill motion data is missing for some skills and uses a fallback.

## Version awareness
- Dataset metadata stores `datasetVersion` and `gameVersion`.
- Assault bosses and buffs are season-specific.
- Boss DEF aliases may change by game version and must be reviewed after updates.
- Score tables and boss HP values are read from data files, not hard-coded in the UI.

## Remaining risks
- Additional Ability effects are text-based approximations.
- Ultimate skills with zero ticks are treated as zero field time.
- Party rotation is simplified to selected skill moves and rotation time.
- The optimizer maximizes the current model, not guaranteed real-game play.