/**
 * Reading what a model sent. The schemas shown to the model are simple; reading is forgiving about
 * form (numbers as text, lists as JSON text, empty values) and strict about meaning.
 */
import { parseMoney, type Paise } from "@otm/shared";
import { similarity } from "@otm/tally";

import { ToolError } from "./errors.ts";
import { parseDate, parsePeriod, checkRange, financialYear, financialYearStart } from "./period.ts";
import type { DateRange } from "./period.ts";

export type Fields = Record<string, unknown>;

const absent = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === "string" && value.trim() === "");

const word = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export class Args {
  readonly #values: Fields;

  /** Refuses names that are not in `known`, so a filter is never silently ignored. */
  constructor(raw: unknown, known: readonly string[], where = "") {
    if (raw !== undefined && (typeof raw !== "object" || raw === null || Array.isArray(raw))) {
      throw new ToolError(`${where || "The input"} must be an object with named fields.`);
    }
    this.#values = (raw ?? {}) as Fields;
    for (const [key, value] of Object.entries(this.#values)) {
      if (known.includes(key) || absent(value)) continue;
      const near = known.find((k) => similarity(key, k) >= 0.5);
      const hint = near ? ` Did you mean "${near}"?` : "";
      const list = known.length > 0 ? `The fields are: ${known.join(", ")}.` : "It takes none.";
      throw new ToolError(`Unknown field "${key}"${where && ` in ${where}`}.${hint} ${list}`);
    }
  }

  has(key: string): boolean {
    return !absent(this.#values[key]);
  }

  text(key: string): string | undefined {
    const value = this.#values[key];
    if (absent(value)) return undefined;
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    throw new ToolError(`"${key}" must be text.`);
  }

  need(key: string, example: string): string {
    const value = this.text(key);
    if (value === undefined) throw new ToolError(`Give "${key}", for example ${example}.`);
    return value;
  }

  /** One of the keys of `choices`, matched ignoring capitals, spaces and punctuation. */
  choice<T extends string>(key: string, choices: Record<T, readonly string[]>): T | undefined {
    const value = this.text(key);
    if (value === undefined) return undefined;
    const wanted = word(value);
    for (const [name, others] of Object.entries(choices) as [T, readonly string[]][]) {
      if ([name, ...others].some((c) => word(c) === wanted)) return name;
    }
    throw new ToolError(`"${key}" must be one of: ${Object.keys(choices).join(", ")}.`);
  }

  integer(key: string, fallback: number, min: number, max: number): number {
    const value = this.text(key);
    if (value === undefined) return fallback;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      throw new ToolError(`"${key}" must be a whole number from ${min} to ${max}.`);
    }
    return number;
  }

  page(): number {
    return this.integer("page", 1, 1, 100_000);
  }

  flag(key: string): boolean | undefined {
    const choice = this.choice(key, { true: ["yes", "1"], false: ["no", "0"] });
    return choice === undefined ? undefined : choice === "true";
  }

  /** A rupee amount, as paise. `zero` allows 0. */
  amount(key: string, zero = false): Paise | undefined {
    const value = this.#values[key];
    if (absent(value)) return undefined;
    if (typeof value !== "string" && typeof value !== "number") {
      throw new ToolError(`"${key}" must be an amount such as 1500 or "1,500.50".`);
    }
    const result = parseMoney(typeof value === "string" ? value.replace(/\/-\s*$/, "") : value);
    if (!result.ok) throw new ToolError(`"${key}": ${result.error}`);
    if (result.paise < 0 || (result.paise === 0 && !zero)) {
      throw new ToolError(
        `"${key}" must be more than zero, without a minus sign. Use debit or credit for the side.`,
      );
    }
    return result.paise;
  }

  date(key: string, today: string): string | undefined {
    const value = this.text(key);
    return value === undefined ? undefined : parseDate(value, today);
  }

  /** A list, also accepted as JSON text, which some models send. */
  list(key: string): unknown[] | undefined {
    let value = this.#values[key];
    if (absent(value)) return undefined;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        // Falls through to the message below.
      }
    }
    if (!Array.isArray(value)) throw new ToolError(`"${key}" must be a list.`);
    return value;
  }

  /** From `period`, or `from` and `to`. This financial year when none is given. */
  range(today: string): DateRange {
    const period = this.text("period");
    const from = this.text("from");
    const to = this.text("to");
    if (period !== undefined) {
      if (from !== undefined || to !== undefined) {
        throw new ToolError('Give either "period", or "from" and "to", not both.');
      }
      return parsePeriod(period, today);
    }
    if (from === undefined && to === undefined) return financialYear(financialYearStart(today));
    const start = from === undefined ? undefined : parsePeriod(from, today).from;
    const end = to === undefined ? today : parsePeriod(to, today).to;
    return checkRange({ from: start ?? `${financialYearStart(end)}-04-01`, to: end });
  }
}
