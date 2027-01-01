import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { LogDeleteResponseSchema } from "@otm/shared";

import { createApp } from "../app.ts";
import { harness, PORT, voucher, type Harness } from "../testing.ts";
import { backupFiles } from "./backups.ts";

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.stop();
});

const DAY = 24 * 60 * 60 * 1000;

function backup(name: string, ageDays: number): string {
  const path = join(h.dir, `backup-${name}.sqlite`);
  writeFileSync(path, "copy");
  const then = new Date(Date.now() - ageDays * DAY);
  utimesSync(path, then, then);
  return path;
}

async function deleteAll(): Promise<{ deleted: number; message?: string | undefined }> {
  const app = createApp({
    core: h.core,
    webFiles: new Map(),
    port: () => PORT,
    control: {
      token: "x",
      openPage: () => undefined,
      trayStatus: () => ({ waiting: 0, unfinished: 0, tally: "unknown" }),
      quit: () => undefined,
    },
  });
  const origin = `http://127.0.0.1:${PORT}`;
  const headers = { host: `127.0.0.1:${PORT}`, origin };
  const session = await app.request("/api/session", {
    method: "POST",
    headers,
    body: JSON.stringify({ code: h.core.auth.createCode() }),
  });
  const cookie = session.headers.get("set-cookie")?.split(";")[0] ?? "";
  const response = await app.request("/api/log/delete", {
    method: "POST",
    headers: { ...headers, cookie },
    body: JSON.stringify({ all: true }),
  });
  return LogDeleteResponseSchema.parse(await response.json());
}

test("the daily cleanup removes backups older than 30 days", () => {
  const old = backup("old", 31);
  const recent = backup("recent", 29);
  h.core.settings.update({ logRetentionDays: null });
  h.core.cleanUp();
  expect(existsSync(old)).toBe(false);
  expect(existsSync(recent)).toBe(true);
});

test("deleting the whole log removes the backups too", async () => {
  backup("a", 1);
  expect((await deleteAll()).message).toBeUndefined();
  expect(backupFiles(h.dir)).toEqual([]);
});

test("a backup that cannot be removed is named", async () => {
  // A folder cannot be removed as a file.
  mkdirSync(join(h.dir, "backup-stuck.sqlite"));
  expect((await deleteAll()).message).toContain("backup-stuck.sqlite");
});

test("deleted entries do not linger in the database files", async () => {
  const marker = "Zebra-crossing-narration";
  h.core.settings.update({ mode: "direct" });
  await h.core.changes.submit(
    {
      target: "voucher",
      operation: "create",
      company: h.company,
      after: voucher({ narration: marker }),
    },
    { client: "Test app" },
  );
  const holds = (): boolean =>
    ["data.sqlite", "data.sqlite-wal"]
      .map((name) => join(h.dir, name))
      .some((path) => existsSync(path) && readFileSync(path).includes(marker));
  expect(holds()).toBe(true);
  h.core.log.delete({ all: true });
  expect(holds()).toBe(false);
});
