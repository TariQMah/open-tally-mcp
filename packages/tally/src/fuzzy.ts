/** Ranked name matching for "did you mean" answers. */

export function normalizeName(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

function pairs(value: string): Map<string, number> {
  const out = new Map<string, number>();
  const text = ` ${value} `;
  for (let i = 0; i < text.length - 1; i++) {
    const pair = text.slice(i, i + 2);
    out.set(pair, (out.get(pair) ?? 0) + 1);
  }
  return out;
}

/** 0 (nothing alike) to 1 (the same name). */
export function similarity(query: string, candidate: string): number {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (q === "" || c === "") return 0;
  if (q === c) return 1;
  if (q.replaceAll(" ", "") === c.replaceAll(" ", "")) return 0.98;

  const qPairs = pairs(q);
  const cPairs = pairs(c);
  let shared = 0;
  for (const [pair, count] of qPairs) shared += Math.min(count, cPairs.get(pair) ?? 0);
  let score = (2 * shared) / (q.length + c.length + 2);

  const words = c.split(" ");
  const wanted = q.split(" ");
  const found = wanted.filter((w) => words.some((word) => word.startsWith(w))).length;
  // Every typed word starts some word of the name: "hdfc" finds "HDFC Bank A/c".
  if (found === wanted.length) score = Math.max(score, 0.75 + 0.2 * (q.length / c.length));
  else score = Math.max(score, (0.6 * found) / wanted.length);
  if (words.map((w) => w[0]).join("") === q) score = Math.max(score, 0.7);
  return Math.min(score, 0.97);
}

export interface Ranked<T> {
  item: T;
  score: number;
}

export function rank<T>(
  query: string,
  items: readonly T[],
  names: (item: T) => readonly string[],
  limit = 10,
): Ranked<T>[] {
  return items
    .map((item) => ({ item, score: Math.max(...names(item).map((n) => similarity(query, n))) }))
    .filter((r) => r.score >= 0.3)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, limit);
}
