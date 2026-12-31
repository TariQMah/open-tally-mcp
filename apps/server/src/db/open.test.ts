import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { renderMigrations } from "../../scripts/render-migrations.ts";
import { MIGRATIONS } from "./migrations.generated.ts";
import { DATABASE_FILE, DatabaseError, openDatabase } from "./open.ts";

const dirs: string[] = [];
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "otm-db-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const backups = (dir: string): string[] => readdirSync(dir).filter((f) => f.startsWith("backup-"));

test("the embedded migrations match the migration folder", () => {
  const file = readFileSync(join(import.meta.dir, "migrations.generated.ts"), "utf8");
  // Run `bun run db:generate` in apps/server when this fails.
  expect(file.replaceAll("\r\n", "\n")).toBe(
    renderMigrations(join(import.meta.dir, "../../drizzle")),
  );
});

test("a new database gets every table and no backup", () => {
  const dir = folder();
  const db = openDatabase(dir);
  expect(db.sqlite.query("SELECT COUNT(*) AS n FROM notes").get()).toEqual({ n: 0 });
  db.close();
  expect(backups(dir)).toEqual([]);
});

test("upgrading an older database keeps its data and backs it up first", () => {
  const dir = folder();
  const old = openDatabase(dir, MIGRATIONS.slice(0, 1));
  old.sqlite
    .query("INSERT INTO secrets (name, value) VALUES (?, ?)")
    .run("mcp_token", "kept-token");
  old.close();

  const db = openDatabase(dir);
  expect(db.sqlite.query("SELECT value FROM secrets").get()).toEqual({ value: "kept-token" });
  expect(db.sqlite.query("SELECT COUNT(*) AS n FROM notes").get()).toEqual({ n: 0 });
  db.close();

  const [backup = ""] = backups(dir);
  const copy = new Database(join(dir, backup));
  expect(copy.query("SELECT value FROM secrets").get()).toEqual({ value: "kept-token" });
  expect(copy.query("SELECT name FROM sqlite_master WHERE name = 'notes'").get()).toBeNull();
  copy.close();
});

test("a failed migration stops, changes nothing and keeps the data", () => {
  const dir = folder();
  const old = openDatabase(dir);
  old.sqlite.query("INSERT INTO secrets (name, value) VALUES ('a', 'b')").run();
  old.close();
  const broken = {
    name: "29990101000000_broken",
    timestamp: 32_472_144_000_000,
    sql: "CREATE TABLE half (id integer);\n--> statement-breakpoint\nNOT SQL AT ALL",
  };

  expect(() => openDatabase(dir, [...MIGRATIONS, broken])).toThrow(DatabaseError);

  const db = openDatabase(dir);
  expect(db.sqlite.query("SELECT value FROM secrets").get()).toEqual({ value: "b" });
  expect(db.sqlite.query("SELECT name FROM sqlite_master WHERE name = 'half'").get()).toBeNull();
  db.close();
});

test("a database from a newer version is refused and left alone", () => {
  const dir = folder();
  openDatabase(dir).close();
  expect(() => openDatabase(dir, MIGRATIONS.slice(0, 1))).toThrow("newer version");
  openDatabase(dir).close();
});

test("a damaged file is never replaced by an empty database", () => {
  const dir = folder();
  const path = join(dir, DATABASE_FILE);
  writeFileSync(path, "this is not a database".repeat(200));
  expect(() => openDatabase(dir)).toThrow(DatabaseError);
  expect(readFileSync(path, "utf8")).toStartWith("this is not a database");
});

test("only the newest backups are kept", async () => {
  const dir = folder();
  openDatabase(dir).close();
  for (let i = 1; i <= 5; i++) {
    const extra = Array.from({ length: i }, (_, n) => ({
      name: `2999010100000${n}_t${n}`,
      timestamp: 32_472_144_000_000 + n,
      sql: `CREATE TABLE t${n} (id integer)`,
    }));
    openDatabase(dir, [...MIGRATIONS, ...extra]).close();
    await Bun.sleep(5);
  }
  expect(backups(dir)).toHaveLength(3);
});
