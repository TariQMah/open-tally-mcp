/**
 * Money is always a whole number of paise. Parsing and formatting work on the digits as text,
 * so no floating-point rupee arithmetic ever happens.
 */
import { z } from "zod";

export const PaiseSchema = z.int();
export type Paise = z.infer<typeof PaiseSchema>;

export type MoneyParseResult = { ok: true; paise: Paise } | { ok: false; error: string };

// Plain digits, Indian grouping (12,34,567) or international grouping (1,234,567).
const WHOLE = /^(\d+|\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)$/;

/** Reads a rupee amount such as "1,23,456.50". Numbers are read through their decimal text. */
export function parseMoney(input: string | number): MoneyParseResult {
  let text = String(input)
    .trim()
    .replace(/^(₹|Rs\.?|INR)\s*/i, "");
  const negative = text.startsWith("-");
  if (negative) text = text.slice(1);

  const parts = text.split(".");
  const whole = parts[0] ?? "";
  const fraction = parts[1];
  if (
    parts.length > 2 ||
    !WHOLE.test(whole) ||
    (fraction !== undefined && !/^\d+$/.test(fraction))
  ) {
    return { ok: false, error: `"${input}" is not a valid amount. Write it like 1500 or 1500.50.` };
  }
  if (fraction !== undefined && fraction.length > 2) {
    return { ok: false, error: `"${input}" has more than 2 decimal places. Use rupees and paise.` };
  }

  const paise = Number(whole.replaceAll(",", "") + (fraction ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) {
    return { ok: false, error: `"${input}" is too large.` };
  }
  return { ok: true, paise: negative && paise !== 0 ? -paise : paise };
}

/** Paise as a plain decimal string, for example "-1234.50". Accepted back by `parseMoney`. */
export function paiseToDecimal(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError("Paise must be a safe whole number.");
  const digits = String(Math.abs(paise)).padStart(3, "0");
  return `${paise < 0 ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Paise with Indian digit grouping, for example "12,34,567.50". No currency symbol. */
export function formatMoney(paise: Paise): string {
  const decimal = paiseToDecimal(paise).replace("-", "");
  const whole = decimal.slice(0, -3);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  const grouped = head ? `${head},${whole.slice(-3)}` : whole;
  return `${paise < 0 ? "-" : ""}${grouped}${decimal.slice(-3)}`;
}

/** Outside input: a rupee amount above zero. The output is paise. */
export const AmountInputSchema = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const result = parseMoney(value);
  if (!result.ok) {
    ctx.addIssue({ code: "custom", message: result.error });
    return z.NEVER;
  }
  if (result.paise <= 0) {
    ctx.addIssue({ code: "custom", message: "The amount must be more than zero." });
    return z.NEVER;
  }
  return result.paise;
});

export const SideSchema = z.enum(["debit", "credit"]);
export type Side = z.infer<typeof SideSchema>;
