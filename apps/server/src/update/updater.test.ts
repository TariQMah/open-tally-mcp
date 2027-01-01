import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { UpdateStatusSchema } from "@otm/shared";

import { isInstalling, readState, writeState } from "./files.ts";
import { EDITING_MS, RefusedUpdate, Updater, type Engine } from "./updater.ts";

let dir: string;
let offered: string | null;
let posting: boolean;
let now: number;
let calls: string[];
let broken: Error | null;
let running: Promise<void>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "otm-update-"));
  offered = "1.1.0";
  posting = false;
  now = 1_000_000_000;
  calls = [];
  broken = null;
  running = Promise.resolve();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const engine: Engine = {
  check: () => Promise.resolve(offered),
  download: () => {
    calls.push("download");
    return broken ? Promise.reject(broken) : Promise.resolve();
  },
  install: () => {
    calls.push("install");
    return process.pid;
  },
  tidy: () => void calls.push("tidy"),
};

const updater = (version = "1.0.0", withEngine: Engine | null = engine): Updater =>
  new Updater({
    engine: withEngine,
    version,
    dataDir: dir,
    posting: () => Promise.resolve(posting),
    holdChanges: async () => {
      calls.push("hold");
      await running;
      return () => void calls.push("release");
    },
    stop: () => void calls.push("stop"),
    startAtLogin: () => Promise.resolve(true),
    now: () => now,
  });

test("a newer version is downloaded, then installed when nothing is in the way", async () => {
  const u = updater();
  await u.check();
  expect(UpdateStatusSchema.parse(u.status())).toMatchObject({
    state: "ready",
    newVersion: "1.1.0",
    releaseNotesUrl: "https://github.com/madrecha/open-tally-mcp/releases/tag/v1.1.0",
  });
  posting = true;
  await u.installWhenSafe();
  u.editing();
  posting = false;
  await u.installWhenSafe();
  expect(calls).toEqual(["download"]);
  now += EDITING_MS;
  await u.installWhenSafe();
  expect(calls).toEqual(["download", "hold", "install", "stop"]);
  expect(readState(dir)).toEqual({ installing: "1.1.0" });
  expect(isInstalling(dir)).toBe(true);
});

test("an older or equal version is never installed", async () => {
  for (const version of ["0.9.0", "1.0.0", null]) {
    offered = version;
    const u = updater();
    await u.check(true);
    expect(u.status().state).toBe("up_to_date");
  }
  expect(calls).toEqual([]);
});

test("update now ignores an open form but not a post", async () => {
  const u = updater();
  u.editing();
  posting = true;
  await expect(u.updateNow()).rejects.toThrow("being sent to Tally");
  posting = false;
  await u.updateNow();
  expect(calls).toEqual(["download", "hold", "install", "stop"]);
});

test("the updater is not started while an accepted change is still being sent", async () => {
  const u = updater();
  await u.check();
  const post = Promise.withResolvers<void>();
  running = post.promise;
  const installing = u.installWhenSafe();
  await Bun.sleep(10);
  expect(calls).toEqual(["download", "hold"]);
  expect(u.status().state).toBe("installing");
  post.resolve();
  await installing;
  expect(calls).toEqual(["download", "hold", "install", "stop"]);
});

test("changes are accepted again when the updater cannot be started", async () => {
  const u = updater("1.0.0", {
    ...engine,
    install: () => {
      throw new Error("blocked");
    },
  });
  await u.check();
  await u.installWhenSafe();
  expect(calls).toEqual(["download", "hold", "release"]);
  expect(u.status().state).toBe("failed");
});

test("with automatic updates off, nothing happens until asked", async () => {
  const u = updater();
  await u.setPreferences({ autoUpdate: false });
  await u.check();
  expect(u.status().state).toBe("available");
  await u.installWhenSafe();
  expect(calls).toEqual([]);
  await u.updateNow();
  expect(calls).toEqual(["download", "hold", "install", "stop"]);
});

test("a refused or interrupted download installs nothing", async () => {
  broken = new RefusedUpdate("It is not signed.");
  const u = updater();
  await u.check();
  expect(u.status()).toMatchObject({
    state: "failed",
    message: "The update was not installed. It is not signed.",
  });
  broken = new Error("connection reset");
  await u.check();
  expect(u.status().message).toContain("could not be downloaded");
  await u.installWhenSafe();
  expect(calls).not.toContain("install");
  broken = null;
  await u.check();
  expect(u.status().state).toBe("ready");
});

test("a version that did not install is not tried again by itself", async () => {
  writeState(dir, { installing: "1.1.0" });
  const u = updater();
  u.recover();
  expect(u.status().state).toBe("failed");
  await u.check();
  expect(calls).toEqual(["tidy"]);
  await u.updateNow();
  expect(calls).toEqual(["tidy", "download", "hold", "install", "stop"]);
});

test("after a good install the record is cleared", () => {
  writeState(dir, { installing: "1.1.0" });
  updater("1.1.0").recover();
  expect(readState(dir)).toEqual({});
});

test("a copy that was not installed says so", async () => {
  const u = updater("1.0.0", null);
  await u.check(true);
  expect(u.status()).toMatchObject({ supported: false, state: "not_checked" });
  await expect(u.updateNow()).rejects.toThrow("does not update itself");
});
