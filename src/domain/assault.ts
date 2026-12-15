/**
 * Deadly Assault (강습전) data.
 *
 * The score table is not a simple damage-to-points line. A boss has 29 HP
 * bars; each bar has its own HP multiplier and point value. The table comes
 * from the public community datamine sheet linked in `sources`.
 */
export interface AssaultScoreBar {
  hp_multiplier: number;
  points: number;
  cumulative_points: number;
  cumulative_hp_fraction: number;
}

export interface AssaultBoss {
  name: string;
  hp: number;
}

export interface AssaultSeason {
  season: number;
  bosses: AssaultBoss[];
}

export interface AssaultAnomalyElement {
  /** Korean sheet label: 연소, 침식, 감전, 쇄빙, 강타, 풍화, 서리. */
  name: string;
  /** Attribute anomaly damage per tick, in sheet units. */
  attribute_per_tick: number;
  /** Disorder base multiplier, or null when the sheet has no value. */
  disorder_base: number | null;
  /** Disorder time coefficient per remaining second. */
  disorder_time: number | null;
}

export interface AssaultData {
  dataset_version: string;
  collected_at: string;
  sources: Record<string, { url: string; notes: string }>;
  score: {
    max_damage_score: number;
    total_hp_multiplier: number;
    bars: AssaultScoreBar[];
    thresholds: { b: number; a: number; s: number };
    adversity_thresholds: { b: number; a: number; s: number };
  };
  seasons: AssaultSeason[];
  empty_seasons: number[];
  anomaly: { elements: AssaultAnomalyElement[] };
  formula: {
    def_constant: number;
    anomaly_base_damage_bonus: number;
    anomaly_level_curve: string;
    notes: string;
  };
}
