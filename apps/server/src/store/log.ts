/** The change log: one entry per change, updated if an unknown outcome is settled later. */
import {
  LogEntrySchema,
  TallyResultSchema,
  type LogDeleteRequest,
  type LogEntry,
  type LogListQuery,
  type LogRetention,
} from "@otm/shared";
import { and, count, desc, eq, gte, inArray, lt } from "drizzle-orm";

import type { Db } from "../db/open.ts";
import { drafts, log } from "../db/schema.ts";
import type { DraftStore, StoredDraft } from "./drafts.ts";

const DAY = 24 * 60 * 60 * 1000;

const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));
const parsed = (value: string | null): unknown => (value === null ? null : JSON.parse(value));

/**
 * A posted entry whose draft holds a result that is not `ok` was saved differently. Read from the
 * draft, so entries logged by earlier versions are marked too.
 */
function differs(outcome: string, result: string | null): boolean {
  if (outcome !== "posted" || result === null) return false;
  return TallyResultSchema.safeParse(parsed(result)).data?.ok === false;
}

/** The moment a day starts on this PC, `later` days after `date`, as stored in the log. */
function dayStart(date: string, later: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day + later).toISOString();
}

export class LogStore {
  constructor(
    private readonly db: Db,
    private readonly drafts: DraftStore,
  ) {}

  record(stored: StoredDraft, outcome: LogEntry["outcome"], message: string): void {
    const { draft } = stored;
    const changed = {
      at: new Date().toISOString(),
      outcome,
      message,
      mode: stored.mode,
      approvedBy: stored.approvedBy,
    };
    this.db.orm
      .insert(log)
      .values({
        ...changed,
        id: crypto.randomUUID(),
        company: draft.company,
        operation: draft.operation,
        target: draft.target,
        draftId: draft.id,
        originClient: draft.originClient,
        before: json(draft.before),
        after: json(draft.after),
      })
      .onConflictDoUpdate({ target: log.draftId, set: changed })
      .run();
  }

  list(query: LogListQuery): { entries: LogEntry[]; total: number } {
    const where = and(
      query.company === undefined ? undefined : eq(log.company, query.company),
      query.operation === undefined ? undefined : eq(log.operation, query.operation),
      query.outcome === undefined ? undefined : eq(log.outcome, query.outcome),
      query.from === undefined ? undefined : gte(log.at, dayStart(query.from, 0)),
      query.to === undefined ? undefined : lt(log.at, dayStart(query.to, 1)),
    );
    const total = this.db.orm.select({ n: count() }).from(log).where(where).get();
    const rows = this.db.orm
      .select({ entry: log, result: drafts.tallyResult })
      .from(log)
      .leftJoin(drafts, eq(drafts.id, log.draftId))
      .where(where)
      .orderBy(desc(log.at))
      .limit(query.limit)
      .offset(query.offset)
      .all();
    return {
      entries: rows.map(({ entry, result }) =>
        LogEntrySchema.parse({
          ...entry,
          savedDifferently: differs(entry.outcome, result),
          before: parsed(entry.before),
          after: parsed(entry.after),
        }),
      ),
      total: total?.n ?? 0,
    };
  }

  /** Deleting by hand also removes the finished drafts, which hold the same copies. */
  delete(request: LogDeleteRequest): number {
    const where =
      "ids" in request
        ? inArray(log.id, request.ids)
        : "before" in request
          ? lt(log.at, new Date(request.before).toISOString())
          : undefined;
    const deleted = this.db.sqlite.transaction(() => {
      const rows = this.db.orm.select({ draftId: log.draftId }).from(log).where(where).all();
      this.db.orm.delete(log).where(where).run();
      if ("all" in request) this.drafts.deleteAllFinished();
      else this.drafts.deleteFinished(rows.flatMap((r) => (r.draftId ? [r.draftId] : [])));
      return rows.length;
    })();
    this.db.scrub();
    return deleted;
  }

  cleanUp(retention: LogRetention, now = Date.now()): void {
    if (retention === null) return;
    const cutoff = new Date(now - retention * DAY).toISOString();
    this.db.orm.delete(log).where(lt(log.at, cutoff)).run();
    this.drafts.deleteFinishedBefore(cutoff);
    this.db.scrub();
  }
}
