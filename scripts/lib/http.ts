import { createHash } from 'node:crypto';

export interface FetchResult {
  url: string;
  status: number;
  body: string;
  sha256: string;
  fetchedAt: string;
}

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  userAgent?: string;
}

const DEFAULT_UA = 'ZZZSimResearch/0.1 (public data research; non-commercial)';

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Polite fetcher: fixed user agent, timeout, bounded retries with backoff.
 * It never evades access control: a 401/403/429 is reported, not worked around.
 */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<FetchResult> {
  const { timeoutMs = 30000, retries = 2, userAgent = DEFAULT_UA } = options;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'user-agent': userAgent,
          accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await res.text();
      if (res.status === 429) {
        throw new Error(`Rate limited (429) at ${url}; stopping instead of retrying aggressively`);
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return { url, status: res.status, body, sha256: sha256(body), fetchedAt: new Date().toISOString() };
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('429') || message.includes('403') || message.includes('401')) break;
      if (attempt < retries) await sleep(1000 * (attempt + 1) * 2);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
