/** HTML/game-text cleanup helpers used by the normalizer. */

export function stripMarkup(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<color=#[0-9A-Fa-f]{6}>/g, '')
    .replace(/<\/color>/g, '')
    .replace(/<IconMap:[^>]+>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\n/g, '\n')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function firstLine(input: string): string {
  return stripMarkup(input).split('\n')[0]?.trim() ?? '';
}

export function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/** Extract "30%" / "+8%" style percentages from a description. */
export function readPercents(text: string): number[] {
  const out: number[] = [];
  const re = /([+-]?\d+(?:\.\d+)?)\s*%/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1];
    if (raw === undefined) continue;
    out.push(Number(raw) / 100);
  }
  return out;
}
