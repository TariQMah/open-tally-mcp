/**
 * How values are shown to the AI. Text that came from Tally or from a person is quoted and kept on
 * one line, so it cannot pretend to be part of the answer, and private details can be hidden.
 */
import { formatMoney, oneLine, type Paise, type Side } from "@otm/shared";

import { ToolError } from "./errors.ts";

export const HIDDEN = "[hidden]";

const PATTERNS: RegExp[] = [
  /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, // email
  /\b\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}\b/gi, // GSTIN
  /\b[A-Z]{5}\d{4}[A-Z]\b/gi, // PAN
  /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, // IFSC
  // Account number after its label.
  /(?<=\b(?:a\/c|acc(?:oun)?t|ac)\s*(?:no\.?|number|#)?\s*[:.-]?\s*)\d[\d -]{2,}\d/gi,
  // Indian mobile numbers, with or without +91, and land lines with an STD code.
  /(?<![\d.,])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![\d]|[.,]\d)/g,
  /(?<![\d.,])0\d{2,4}[\s-]\d{6,8}(?!\d)/g,
  // Any other long run of digits: account, card and phone numbers. Our amounts have commas.
  /(?<![\d.,])\d(?:[ -]?\d){8,}(?![\d]|[.,]\d)/g,
];

const ADDRESS_WORDS =
  /\b(road|rd|street|nagar|colony|sector|plot|flat|floor|building|bldg|marg|lane|gali|chowk|society|apartment|near|opp|dist|taluka|village|pin ?code|shop no)\b/gi;
const PINCODE = /(?<![\d.,])[1-9]\d{2}\s?\d{3}(?![\d]|[.,]\d)/;

function redactNumbers(text: string): string {
  let out = text;
  for (const pattern of PATTERNS) out = out.replace(pattern, HIDDEN);
  return out;
}

/** Hides private details in free text. Addresses can only be guessed at. */
export function redact(text: string): string {
  const words = text.match(ADDRESS_WORDS)?.length ?? 0;
  if (words >= 2 || (words === 1 && PINCODE.test(text))) return "[hidden: looks like an address]";
  return redactNumbers(text);
}

/** For our own messages: what they quote is checked as free text, the rest only for numbers. */
export function redactMessage(message: string): string {
  return redactNumbers(message.replace(/"([^"]*)"/g, (_, quoted: string) => `"${redact(quoted)}"`));
}

export const rupees = (paise: Paise): string =>
  paise < 0 ? `-₹${formatMoney(-paise)}` : `₹${formatMoney(paise)}`;

/** "₹1,500.00 debit". */
export const amount = (value: { side: Side; amountPaise: Paise }): string =>
  value.amountPaise === 0 ? "₹0.00" : `${rupees(value.amountPaise)} ${value.side}`;

export class Shown {
  readonly hide: boolean;

  constructor(hide: boolean) {
    this.hide = hide;
  }

  /** Private details removed, if the setting asks. */
  clean(text: string): string {
    const line = oneLine(text);
    return this.hide ? redact(line) : line;
  }

  /** Data, in quotes. Very long text is cut. */
  text(value: string, max = 300): string {
    const clean = this.clean(value);
    return JSON.stringify(clean.length > max ? `${clean.slice(0, max)}…` : clean);
  }

  /** A field that is private as a whole, such as an address. */
  private(value: string): string {
    return this.hide ? HIDDEN : this.text(value, 500);
  }
}

export const PAGE_SIZE = 50;

/** One page of a list, and the sentence that says how much is left out. */
export function paginate<T>(
  items: readonly T[],
  page: number,
  what: string,
): { rows: T[]; footer: string } {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  if (page > pages) throw new ToolError(`There is no page ${page}. The last page is ${pages}.`);
  const start = (page - 1) * PAGE_SIZE;
  const rows = items.slice(start, start + PAGE_SIZE);
  if (pages === 1) return { rows, footer: "" };
  const range = `Showing ${what} ${start + 1} to ${start + rows.length} of ${items.length}.`;
  const more = page < pages ? ` Ask for page ${page + 1} to see more.` : " This is the last page.";
  return { rows, footer: `${range}${more} Totals cover all ${items.length} found.` };
}

/** "Payment" "12": the voucher type and number, which both come from Tally. */
export const entryName = (
  shown: Shown,
  v: { voucherTypeName: string; voucherNumber: string },
): string =>
  [v.voucherTypeName, v.voucherNumber]
    .filter((part) => part !== "")
    .map((part) => shown.text(part, 100))
    .join(" ");
