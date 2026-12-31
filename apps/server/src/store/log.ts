/** The change log: one entry per change, updated if an unknown outcome is settled later. */
import {
  LogEntrySchema,
  type LogDeleteRequest,
  type LogEntry,
  type LogListQuery,
  type LogRetention,
} from "@otm/shared";
import { count, desc, eq, inArray, lt, type SQL } from "drizzle-orm";

import type { Db } from "../db/open.ts";
import { log } from "../db/schema.ts";
import type { DraftStore, StoredDraft } from "./drafts.ts";

const DAY = 24 * 60 * 60 * 1000;

const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));
const parsed = (value: string | null): unknown => (value === null ? null : JSON.parse(value));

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
    const where: SQL | undefined =
      query.company === undefined ? undefined : eq(log.company, query.company);
    const total = this.db.orm.select({ n: count() }).from(log).where(where).get();
    const rows = this.db.orm
      .select()
      .from(log)
      .where(where)
      .orderBy(desc(log.at))
      .limit(query.limit)
      .offset(query.offset)
      .all();
    return {
      entries: rows.map((r) =>
        LogEntrySchema.parse({ ...r, before: parsed(r.before), after: parsed(r.after) }),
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
    return this.db.sqlite.transaction(() => {
      const rows = this.db.orm.select({ draftId: log.draftId }).from(log).where(where).all();
      this.db.orm.delete(log).where(where).run();
      if ("all" in request) this.drafts.deleteAllFinished();
      else this.drafts.deleteFinished(rows.flatMap((r) => (r.draftId ? [r.draftId] : [])));
      return rows.length;
    })();
  }

  cleanUp(retention: LogRetention, now = Date.now()): void {
    if (retention === null) return;
    const cutoff = new Date(now - retention * DAY).toISOString();
    this.db.orm.delete(log).where(lt(log.at, cutoff)).run();
    this.drafts.deleteFinishedBefore(cutoff);
  }
}
