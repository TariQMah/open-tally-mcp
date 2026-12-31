/**
 * Dates and periods as people write them. The financial year is April to March, and numeric dates
 * are day first, as in India. Anything that could mean two things is refused.
 */
import { ToolError } from "./errors.ts";

export interface DateRange {
  from: string;
  to: string;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const DATE_HELP = 'Write it as 2026-04-01, 01-04-2026 or "1 Apr 2026".';
const PERIOD_HELP =
  'Use "this FY", "last FY", "this month", "last quarter", "April 2026", "FY 2026-27", ' +
  '"1 Apr 2026 to 30 Jun 2026", or give from and to.';

const pad = (n: number): string => String(n).padStart(2, "0");

function iso(year: number, month: number, day: number, input: string): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 2099 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new ToolError(`"${input}" is not a real date. ${DATE_HELP}`);
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function monthNumber(word: string): number {
  if (word.length < 3) return 0;
  if (word === "sept") return 9;
  return MONTHS.findIndex((m) => m === word || m.slice(0, 3) === word) + 1;
}

/** Today on this computer, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "2026-04-01" as "1-Apr-2026", which cannot be misread. */
export function showDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  if (!year || !name || !day) return date;
  return `${day}-${name.charAt(0).toUpperCase()}${name.slice(1, 3)}-${year}`;
}

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** `month` counts from 1 and may run outside 1 to 12. */
function months(year: number, month: number, count: number): DateRange {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month - 1 + count, 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

export function financialYearStart(date: string): number {
  const year = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 4 ? year : year - 1;
}

export const financialYear = (startYear: number): DateRange => months(startYear, 4, 12);

export function parseDate(input: string, today: string): string {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ");
  if (text === "today") return today;
  if (text === "yesterday") return addDays(today, -1);

  const ymd =
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(t.*)?$/.exec(text) ??
    /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (ymd) return iso(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]), input);

  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  if (dmy) {
    if (Number(dmy[2]) > 12) {
      throw new ToolError(`"${input}": dates are day-month-year here. ${DATE_HELP}`);
    }
    return iso(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]), input);
  }

  const dayFirst = /^(\d{1,2})[- /]?([a-z]+)[- /']+(\d{2}|\d{4})$/.exec(text);
  const monthFirst = /^([a-z]+)[- ](\d{1,2}) (\d{4})$/.exec(text);
  const named = dayFirst
    ? { day: dayFirst[1], month: dayFirst[2], year: dayFirst[3] }
    : monthFirst
      ? { day: monthFirst[2], month: monthFirst[1], year: monthFirst[3] }
      : null;
  const month = monthNumber(named?.month ?? "");
  if (named && month > 0) {
    const year = Number(named.year?.length === 2 ? `20${named.year}` : named.year);
    return iso(year, month, Number(named.day), input);
  }

  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2}$/.test(text)) {
    throw new ToolError(`"${input}" is not clear. Write the year in full. ${DATE_HELP}`);
  }
  if (/^\d{1,2}([-/.]\d{1,2}| ?[a-z]+)$/.test(text) || /^[a-z]+ \d{1,2}$/.test(text)) {
    throw new ToolError(`"${input}" has no year. Add the year. ${DATE_HELP}`);
  }
  throw new ToolError(`"${input}" is not a date I can read. ${DATE_HELP}`);
}

/** A period name, a month, a financial year or one date, without "to". */
function single(input: string, text: string, today: string): DateRange {
  const fy = financialYearStart(today);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  // The first month of the present quarter; April starts a financial year and a quarter.
  const quarter = month - ((month - 1) % 3);

  const relative = text
    .replace(/^current /, "this ")
    .replace(/^(previous|prior) /, "last ")
    .replace(/\b(financial year|fiscal year|year)$/, "fy");
  switch (relative) {
    case "this fy":
      return financialYear(fy);
    case "last fy":
      return financialYear(fy - 1);
    case "this month":
      return months(year, month, 1);
    case "last month":
      return months(year, month - 1, 1);
    case "this quarter":
      return months(year, quarter, 3);
    case "last quarter":
      return months(year, quarter - 3, 3);
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "ytd":
    case "year to date":
    case "this fy to date":
    case "this fy so far":
      return { from: `${fy}-04-01`, to: today };
  }

  const days = /^(?:last|past) (\d{1,4}) days$/.exec(text);
  if (days) return { from: addDays(today, 1 - Math.max(1, Number(days[1]))), to: today };

  const q = /^q([1-4])(?: (?:of )?(?:fy ?)?(\d{4}|\d{2})(-\d{2,4})?)?$/.exec(text);
  if (q) {
    const [, number = "1", written, second] = q;
    if (written && !second) {
      throw new ToolError(`"${input}" is not clear. Write the year as 2026-27.`);
    }
    const start = written ? Number(written.length === 2 ? `20${written}` : written) : fy;
    return months(start, 4 + (Number(number) - 1) * 3, 3);
  }

  const span = /^(fy ?)?(\d{4}|\d{2}) ?[-/] ?(\d{4}|\d{2})$/.exec(text);
  if (span) {
    const [, marked, first = "", second = ""] = span;
    const start = Number(first.length === 2 ? `20${first}` : first);
    const follows = Number(second) % 100 === (start + 1) % 100;
    const couldBeMonth = first.length === 4 && second.length === 2 && Number(second) <= 12;
    if (follows && (marked || !couldBeMonth)) return financialYear(start);
    if (!marked && couldBeMonth && !follows && Number(second) >= 1) {
      return months(start, Number(second), 1);
    }
    throw new ToolError(`"${input}" is not clear. Write "FY 2026-27" or "April 2026".`);
  }

  const named = /^([a-z]+)[- ']*(\d{4}|\d{2})$/.exec(text);
  const namedMonth = monthNumber(named?.[1] ?? "");
  if (named && namedMonth > 0) {
    if (named[2]?.length !== 4) {
      throw new ToolError(`"${input}" is not clear. Write the month and full year: "April 2026".`);
    }
    return months(Number(named[2]), namedMonth, 1);
  }
  if (monthNumber(text) > 0) {
    throw new ToolError(`"${input}" has no year. Write it as "April 2026".`);
  }
  if (/^(fy ?)?\d{4}$/.test(text)) {
    throw new ToolError(
      `"${input}" is not clear. Write "FY 2026-27" for April 2026 to March 2027.`,
    );
  }

  if (!/\d/.test(text)) {
    throw new ToolError(`"${input}" is not a period I can read. ${PERIOD_HELP}`);
  }
  const date = parseDate(text, today);
  return { from: date, to: date };
}

export function parsePeriod(input: string, today: string): DateRange {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^(for |in |during |the )+/, "");
  const since = /^(?:since|from) (?!.* (?:to|till|until) )(.+)$/.exec(text);
  if (since) return checkRange({ from: single(input, since[1] ?? "", today).from, to: today });
  // A spaced hyphen separates two dates; an unspaced one belongs to a date.
  const between = /^(?:from |between )?(.+?) (?:to|till|until|and|-) (.+)$/.exec(text);
  if (!between) return single(input, text, today);
  return checkRange({
    from: single(input, between[1] ?? "", today).from,
    to: single(input, between[2] ?? "", today).to,
  });
}

export function checkRange(range: DateRange): DateRange {
  if (range.from > range.to) {
    throw new ToolError(
      `The period starts on ${showDate(range.from)}, after it ends on ${showDate(range.to)}.`,
    );
  }
  return range;
}
