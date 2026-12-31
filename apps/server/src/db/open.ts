/**
 * Opens the database and brings it up to date. A database that cannot be upgraded stops the app;
 * it is never replaced by an empty one.
 */
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";

import { backupFiles, removeFiles } from "./backups.ts";
import { MIGRATIONS } from "./migrations.generated.ts";

export type Migration = (typeof MIGRATIONS)[number];

export const DATABASE_FILE = "data.sqlite";
const BACKUPS_KEPT = 3;

/** `message` is plain English and safe to show to the user. */
export class DatabaseError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DatabaseError";
  }
}

export interface Db {
  sqlite: Database;
  orm: ReturnType<typeof drizzle>;
  dir: string;
  /** After deleting rows: leaves no copy of them in the write-ahead log. */
  scrub(): void;
  close(): void;
}

export function openDatabase(dir: string, migrations: readonly Migration[] = MIGRATIONS): Db {
  const path = join(dir, DATABASE_FILE);
  let sqlite: Database | undefined;
  try {
    mkdirSync(dir, { recursive: true });
    const existed = existsSync(path) && statSync(path).size > 0;
    sqlite = new Database(path, { create: true, strict: true });
    sqlite.run("PRAGMA busy_timeout = 5000");
    const applied = appliedMigrations(sqlite);
    const known = new Set(migrations.map((m) => m.name));
    if (applied.some((name) => !known.has(name))) {
      throw new DatabaseError(
        "The data was written by a newer version of Open Tally MCP. Install the latest version. " +
          `Nothing was changed. File: ${path}`,
      );
    }
    sqlite.run("PRAGMA journal_mode = WAL");
    sqlite.run("PRAGMA synchronous = FULL");
    // Deleted rows are overwritten, not just marked free.
    sqlite.run("PRAGMA secure_delete = ON");
    const orm = drizzle({ client: sqlite });
    if (migrations.some((m) => !applied.includes(m.name))) {
      if (existed) backUp(sqlite, dir);
      migrate(orm, [...migrations]);
    }
    const db = sqlite;
    return {
      sqlite: db,
      orm,
      dir,
      scrub: () => void db.query("PRAGMA wal_checkpoint(TRUNCATE)").get(),
      close: () => db.close(),
    };
  } catch (error) {
    sqlite?.close();
    if (error instanceof DatabaseError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new DatabaseError(
      "Open Tally MCP could not open or upgrade its data, so it has stopped. Nothing was deleted. " +
        `File: ${path}. Reason: ${reason}`,
      { cause: error },
    );
  }
}

/** Empty for a new database. */
function appliedMigrations(sqlite: Database): string[] {
  const table = sqlite
    .query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get();
  if (!table) return [];
  return sqlite
    .query<{ name: string }, []>("SELECT name FROM __drizzle_migrations")
    .all()
    .map((row) => row.name);
}

/** `VACUUM INTO` takes a consistent copy, including what is still in the WAL file. */
function backUp(sqlite: Database, dir: string): void {
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  sqlite.query("VACUUM INTO ?").run(join(dir, `backup-${stamp}.sqlite`));
  removeFiles(backupFiles(dir).slice(0, -BACKUPS_KEPT));
}
