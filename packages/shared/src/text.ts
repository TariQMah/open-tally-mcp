/**
 * Text that came from Tally or from another program can hold characters that an AI reads and a
 * person cannot see.
 */

/**
 * Format characters, tag characters and the second set of variation selectors. The two joiners
 * that Indian scripts need (U+200C and U+200D) stay.
 */
const HIDDEN_CHARS = /(?!\u200C|\u200D)(?:\p{Cf}|[\u{E0000}-\u{E007F}]|[\u{E0100}-\u{E01EF}])/gu;

export const stripHidden = (text: string): string => text.replace(HIDDEN_CHARS, "");

/** One line, without hidden or control characters. */
export const oneLine = (text: string): string =>
  stripHidden(text).replace(/[\p{Cc}\u2028\u2029]+/gu, " ");

/** A name in a message: cleaned, in quotes, and cut if very long. */
export function quoted(value: string, max = 100): string {
  const clean = oneLine(value).trim();
  return JSON.stringify(clean.length > max ? `${clean.slice(0, max)}…` : clean);
}
