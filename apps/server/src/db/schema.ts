/**
 * The database. After a change run `bun run db:generate` in apps/server; never edit a migration
 * that has been released.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** One row, id 1, holding the settings as JSON. */
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  data: text("data").notNull(),
});

/** Tokens, the PIN hash and the PIN attempt counter. */
export const secrets = sqliteTable("secrets", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
});

export const sessions = sqliteTable("sessions", {
  /** SHA-256 of the cookie value. */
  hash: text("hash").primaryKey(),
  expiresAt: integer("expires_at").notNull(),
});

export const drafts = sqliteTable(
  "drafts",
  {
    id: text("id").primaryKey(),
    company: text("company").notNull(),
    target: text("target").notNull(),
    operation: text("operation").notNull(),
    targetId: text("target_id"),
    status: text("status").notNull(),
    revision: integer("revision").notNull(),
    originClient: text("origin_client").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    validationMessages: text("validation_messages").notNull(),
    tallyResult: text("tally_result"),
    before: text("before"),
    after: text("after"),
    /** The entry's version and date when the draft was made. */
    alterId: integer("alter_id"),
    entryDate: text("entry_date"),
    /** Tally's identifier of the existing entry. */
    tallyKey: text("tally_key"),
    mode: text("mode").notNull(),
    approvedBy: text("approved_by"),
    lockedLedgers: text("locked_ledgers"),
  },
  (t) => [index("drafts_status").on(t.status, t.createdAt)],
);

export const log = sqliteTable(
  "log",
  {
    id: text("id").primaryKey(),
    at: text("at").notNull(),
    company: text("company").notNull(),
    operation: text("operation").notNull(),
    target: text("target").notNull(),
    draftId: text("draft_id"),
    originClient: text("origin_client").notNull(),
    mode: text("mode").notNull(),
    approvedBy: text("approved_by"),
    outcome: text("outcome").notNull(),
    message: text("message").notNull(),
    before: text("before"),
    after: text("after"),
  },
  (t) => [uniqueIndex("log_draft").on(t.draftId), index("log_at").on(t.at)],
);

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    company: text("company").notNull(),
    text: text("text").notNull(),
    status: text("status").notNull(),
    suggestedBy: text("suggested_by"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("notes_company").on(t.company, t.status)],
);

/** Ledgers created by this app, for the "only its own entries" setting. */
export const ownLedgers = sqliteTable(
  "own_ledgers",
  {
    company: text("company").notNull(),
    tallyId: text("tally_id").notNull(),
  },
  (t) => [uniqueIndex("own_ledgers_key").on(t.company, t.tallyId)],
);
