/**
 * Reading a long period a few months at a time. Tally's work grows with the period it is given,
 * whatever the filter, and it cannot be told to stop, so no request may cover more than a little.
 */
import type { Completeness, ReadOptions, StoppedBy } from "./types.ts";
import { addDays } from "./values.ts";

/** What one request should take. */
const TARGET_MS = 2000;
/** Lets Tally's window respond between requests. */
export const PAUSE_MS = 200;
const DEFAULT_DEADLINE_MS = 45_000;

export interface Chunk {
  /** The period to give Tally: whole months, which Education mode accepts. */
  period: { from: string; to: string };
  /** The dates to keep, both included. */
  from: string;
  to: string;
}

export interface ChunkPlan {
  from: string;
  to: string;
  /** Date of the newest entry: the empty time after it is read in one request. */
  lastEntry: string;
  order: "oldestFirst" | "newestFirst";
  /** Months in the first request, and the most in any. */
  firstMonths: number;
  maxMonths: number;
}

export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;

export function addMonths(date: string, months: number): string {
  const [year = 0, month = 0] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

/** The deadline and abort signal of one operation, shared by all its requests. */
export class Budget {
  readonly #until: number;
  readonly #signal: AbortSignal | undefined;

  constructor(options: ReadOptions = {}) {
    this.#until = Date.now() + (options.deadlineMs ?? DEFAULT_DEADLINE_MS);
    this.#signal = options.signal;
  }

  exhausted(): StoppedBy | undefined {
    if (this.#signal?.aborted) return "aborted";
    return Date.now() >= this.#until ? "deadline" : undefined;
  }
}

/**
 * Calls `read` for one chunk after another until the period is covered, the budget runs out, or
 * `read` returns `true` to say it has enough.
 */
export async function readInChunks(
  plan: ChunkPlan,
  budget: Budget,
  read: (chunk: Chunk) => Promise<boolean | void>,
): Promise<Completeness> {
  const oldestFirst = plan.order === "oldestFirst";
  const first = monthStart(plan.from);
  const end = addMonths(plan.to, 1);
  // Nothing is dated after this month, so the rest costs Tally nothing.
  const afterEntries = plan.lastEntry ? addMonths(plan.lastEntry, 1) : first;
  let edge = oldestFirst ? first : end;
  let months = plan.firstMonths;
  let covered: Completeness["covered"] = null;
  const done = (): boolean => (oldestFirst ? edge >= end : edge <= first);

  while (!done()) {
    const stoppedBy = budget.exhausted();
    if (stoppedBy) return { complete: false, covered, stoppedBy };

    let start: string;
    let stop: string;
    if (oldestFirst) {
      start = edge;
      stop = start >= afterEntries ? end : addMonths(start, months);
      if (stop > end) stop = end;
      edge = stop;
    } else {
      stop = edge;
      // The empty tail is joined to the newest months with entries.
      start = max(addMonths(stop > afterEntries ? afterEntries : stop, -months), first);
      edge = start;
    }
    const chunk: Chunk = {
      period: { from: start, to: stop },
      from: max(start, plan.from),
      to: min(addDays(stop, -1), plan.to),
    };
    const began = performance.now();
    const enough = await read(chunk);
    const took = Math.max(1, performance.now() - began);

    covered = {
      from: oldestFirst ? plan.from : chunk.from,
      to: oldestFirst ? chunk.to : plan.to,
    };
    if (done()) break;
    if (enough) return { complete: false, covered, stoppedBy: "limit" };
    // Grow by no more than double, so one quiet month cannot cause a huge request.
    months = Math.floor(months * Math.min(2, TARGET_MS / took));
    months = Math.max(1, Math.min(plan.maxMonths, months));
    await Bun.sleep(PAUSE_MS);
  }
  return { complete: true, covered: { from: plan.from, to: plan.to } };
}

const max = (a: string, b: string): string => (a > b ? a : b);
const min = (a: string, b: string): string => (a < b ? a : b);
