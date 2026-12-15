/**
 * Provenance model. Every imported value must be traceable to a source,
 * a collection time, a game version and a confidence level.
 */

export type SourceSite = 'nanoka' | 'enka' | 'prydwen' | 'laqoos' | 'manual' | 'derived';

export type SourceType = 'page_html' | 'embedded_json' | 'public_api' | 'github_store' | 'manual_entry' | 'calculation';

export type Confidence = 'official' | 'multi_source' | 'experimental' | 'single_source' | 'estimated' | 'unverified';

export type VerificationStatus = 'verified' | 'partially_verified' | 'unverified' | 'conflicting' | 'blocked';

export interface SourceRef {
  source_site: SourceSite;
  source_url: string;
  source_type: SourceType;
  collected_at: string;
  last_verified_at: string | null;
  game_version: string | null;
  source_version: string | null;
  confidence: Confidence;
  verification_status: VerificationStatus;
  notes: string;
}

export function makeSource(input: Omit<SourceRef, 'last_verified_at'> & { last_verified_at?: string | null }): SourceRef {
  return {
    ...input,
    last_verified_at: input.last_verified_at ?? input.collected_at,
  };
}

export const CONFIDENCE_RANK: Record<Confidence, number> = {
  official: 6,
  multi_source: 5,
  experimental: 4,
  single_source: 3,
  estimated: 2,
  unverified: 1,
};

export function strongestConfidence(values: Confidence[]): Confidence {
  let best: Confidence = 'unverified';
  for (const v of values) {
    if (CONFIDENCE_RANK[v] > CONFIDENCE_RANK[best]) best = v;
  }
  return best;
}

export interface SourcedValue<T> {
  value: T;
  sources: SourceRef[];
  confidence: Confidence;
}

export interface ValidationIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  entity?: string;
}
