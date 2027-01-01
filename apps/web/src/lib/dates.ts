/** Dates typed as day, month, year, the way Tally takes them. Stored as "2027-04-01". */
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
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface Ymd {
  year: number;
  month: number;
  day: number;
}

export const toIso = ({ year, month, day }: Ymd): string =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const daysIn = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export function fromIso(iso: string): Ymd | null {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!found) return null;
  const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3])];
  const real = year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
  return real ? { year, month, day } : null;
}

export const isIsoDate = (text: string): boolean => fromIso(text) !== null;

export function todayIso(now = new Date()): string {
  return toIso({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

export type DateResult = { ok: true; iso: string } | { ok: false; error: string };

const HELP = "Type day, month and year, for example 1-4-2027.";

function monthOf(text: string): number | null {
  if (/^\d{1,2}$/.test(text)) return Number(text);
  if (text.length < 3) return null;
  const index = MONTHS.findIndex((name) => name.startsWith(text) || text === "sept");
  if (text === "sept") return 9;
  return index < 0 ? null : index + 1;
}

/** The year in which `month` falls within the financial year (April to March) of `date`. */
function financialYear(date: Ymd, month: number): number {
  const start = date.month >= 4 ? date.year : date.year - 1;
  return month >= 4 ? start : start + 1;
}

/**
 * Accepts 1-4-27, 1/4/2027, 1.4.27, 1 Apr 2027, 1-4 and just 1. What is left out is taken from
 * `base`, the date already there: a day alone stays in its month, and a day and month stay in its
 * financial year, as in Tally. An empty box gives an empty date.
 */
export function parseDate(text: string, base: string): DateResult {
  const clean = text.trim().toLowerCase();
  if (clean === "") return { ok: true, iso: "" };
  // A date already in the stored form.
  if (fromIso(clean)) return { ok: true, iso: clean };
  const parts = clean.split(/[\s./,-]+/).filter(Boolean);
  const from = fromIso(base) ?? fromIso(todayIso())!;
  const [dayText = "", monthText, yearText] = parts;
  if (parts.length > 3 || !/^\d{1,2}$/.test(dayText)) return { ok: false, error: HELP };
  const month = monthText === undefined ? from.month : monthOf(monthText);
  if (month === null) return { ok: false, error: HELP };
  let year = monthText === undefined ? from.year : financialYear(from, month);
  if (yearText !== undefined) {
    if (!/^(\d{2}|\d{4})$/.test(yearText)) {
      return { ok: false, error: "Type the year with two or four digits." };
    }
    year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
  }
  if (month < 1 || month > 12) return { ok: false, error: "There is no such month. " + HELP };
  const day = Number(dayText);
  const iso = toIso({ year, month, day });
  return fromIso(iso)
    ? { ok: true, iso }
    : { ok: false, error: "There is no such date. Check the day and the month." };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "1-Apr-2027", as written in the box. */
export function boxText(iso: string): string {
  const date = fromIso(iso);
  if (!date) return iso;
  return `${date.day}-${capital(MONTHS[date.month - 1]!.slice(0, 3))}-${date.year}`;
}

/** "Thursday, 1 April 2027". */
export function longText(iso: string): string {
  const date = fromIso(iso);
  if (!date) return "";
  const weekday = DAYS[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()]!;
  return `${weekday}, ${date.day} ${capital(MONTHS[date.month - 1]!)} ${date.year}`;
}

export const monthTitle = (year: number, month: number): string =>
  `${capital(MONTHS[month - 1]!)} ${year}`;

/** The weeks of a month, Monday first; 0 is a blank cell. */
export function monthGrid(year: number, month: number): number[][] {
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells = Array.from({ length: lead }, () => 0);
  for (let day = 1; day <= daysIn(year, month); day++) cells.push(day);
  while (cells.length % 7) cells.push(0);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
}

export function addDays(iso: string, days: number): string {
  const date = fromIso(iso) ?? fromIso(todayIso())!;
  const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return moved.toISOString().slice(0, 10);
}
