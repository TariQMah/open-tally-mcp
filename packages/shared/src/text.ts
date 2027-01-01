/**
 * Text that came from Tally or from another program can hold characters that an AI reads and a
 * person cannot see.
 */

/**
 * Format characters, and everything Unicode says to show as nothing: tag characters, variation
 * selectors, fillers and the like. The two joiners that Indian scripts need (U+200C and U+200D)
 * stay.
 */
const HIDDEN_CHARS = /(?!\u200C|\u200D)[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** One joiner shapes a letter. More in a row show nothing new. */
const JOINER_RUN = /([\u200C\u200D])[\u200C\u200D]+/g;

export const stripHidden = (text: string): string =>
  text.replace(HIDDEN_CHARS, "").replace(JOINER_RUN, "$1");

/** One line, without hidden or control characters. */
export const oneLine = (text: string): string =>
  stripHidden(text).replace(/[\p{Cc}\u2028\u2029]+/gu, " ");

/** A name in a message: cleaned, in quotes, and cut if very long. */
export function quoted(value: string, max = 100): string {
  const clean = oneLine(value).trim();
  return JSON.stringify(clean.length > max ? `${clean.slice(0, max)}…` : clean);
}
