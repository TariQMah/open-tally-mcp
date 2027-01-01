import { afterEach, beforeEach, expect, test } from "bun:test";

import { SettingsSchema, StatusResponseSchema } from "@otm/shared";
import type { Hono } from "hono";

import { createApp } from "../app.ts";
import { harness, PORT, voucher, type Harness } from "../testing.ts";
import type { Answer } from "./answer.ts";
import type { Confirm } from "./ask.ts";

const HOST = `127.0.0.1:${PORT}`;

let h: Harness;
let app: Hono;
let cookie: string;
let answer: Answer;
let asked: number;
/** Stands in for Windows. A test may replace it. */
let windows: Confirm;

beforeEach(async () => {
  h = harness();
  answer = "confirmed";
  asked = 0;
  windows = async () => answer;
  app = createApp({
    core: h.core,
    webFiles: new Map(),
    port: () => PORT,
    control: {
      token: "control-token",
      openPage: () => {},
      trayStatus: () => ({ waiting: 0, unfinished: 0, tally: "unknown" }),
      quit: () => {},
    },
    confirm: (signal) => {
      asked++;
      return windows(signal);
    },
  });
  const response = await send("POST", "/api/session", { code: h.core.auth.createCode() }, "");
  cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
});
afterEach(async () => {
  await h.stop();
});

async function send(method: string, path: string, body?: unknown, as = cookie): Promise<Response> {
  return app.request(path, {
    method,
    headers: {
      host: HOST,
      ...(method === "GET" ? {} : { origin: `http://${HOST}` }),
      ...(as ? { cookie: as } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const reset = () => send("POST", "/api/settings/pin/reset");
const status = async () =>
  StatusResponseSchema.parse(await (await send("GET", "/api/status")).json());
const message = async (response: Response) =>
  ((await response.json()) as { error: { message: string } }).error.message;
const setPin = () => h.core.auth.changePin({ newPin: "1234" });

test("needs a signed-in page, and a PIN to reset", async () => {
  expect((await send("POST", "/api/settings/pin/reset", undefined, "")).status).toBe(401);
  expect((await reset()).status).toBe(409);
  expect(asked).toBe(0);
});

test("removes only the PIN and its lock, and turns Direct Write off", async () => {
  await setPin();
  h.core.settings.update({
    mode: "direct",
    companyModes: { A: "direct", B: "read_only" },
    hideSensitive: true,
    editScope: "own",
  });
  h.core.settings.update({ mode: "approval", companyModes: {} });
  const outcome = await h.core.changes.submit(
    { target: "voucher", operation: "create", company: h.company, after: voucher() },
    { client: "Test app" },
  );
  expect(outcome.status).toBe("draft");
  h.core.settings.update({ mode: "direct", companyModes: { A: "direct", B: "read_only" } });
  for (let i = 0; i < 5; i++) await h.core.auth.requirePin("0000").catch(() => {});
  await expect(h.core.auth.requirePin("1234")).rejects.toMatchObject({ status: 429 });
  const before = h.core.settings.get();
  const drafts = h.core.drafts.list({ limit: 10, offset: 0 });

  const response = await reset();
  expect(response.status).toBe(200);
  expect(SettingsSchema.parse(await response.json())).toEqual({
    ...before,
    mode: "approval",
    companyModes: { A: "approval", B: "read_only" },
    approvalPinEnabled: false,
  });
  expect(h.core.drafts.list({ limit: 10, offset: 0 })).toEqual(drafts);
  expect((await status()).pinReset).toMatchObject({ directWriteTurnedOff: true, seen: false });

  // A new PIN starts without the old lock.
  await setPin();
  await h.core.auth.requirePin("1234");
});

test("keeps the record after the notice is read, and after a restart", async () => {
  await setPin();
  expect((await status()).pinReset).toBeNull();
  await reset();
  expect((await status()).pinReset).toMatchObject({ directWriteTurnedOff: false, seen: false });
  expect((await send("POST", "/api/settings/pin/reset/seen")).status).toBe(200);
  expect((await status()).pinReset?.seen).toBe(true);
  expect(h.restart().auth.lastReset()?.seen).toBe(true);
});

test("changes nothing unless Windows confirmed", async () => {
  await setPin();
  h.core.settings.update({ mode: "direct" });
  const refusals: [Answer, number][] = [
    ["cancelled", 403],
    ["wrong", 403],
    ["locked", 429],
  ];
  for (const [refusal, code] of refusals) {
    answer = refusal;
    const response = await reset();
    expect(response.status).toBe(code);
    expect(await message(response)).toContain("unchanged");
  }
  expect(h.core.auth.pinEnabled).toBe(true);
  expect(h.core.settings.get().mode).toBe("direct");
  expect(h.core.auth.lastReset()).toBeNull();
});

test("has a plain sentence for every other answer", async () => {
  await setPin();
  const rest: Answer[] = ["other_account", "no_password", "restricted"];
  for (const refusal of rest) {
    answer = refusal;
    expect((await reset()).status).toBe(403);
  }
  h.core.db.sqlite.query("DELETE FROM secrets WHERE name = 'pin_reset_prompts'").run();
  for (const refusal of ["not_possible", "timed_out", "failed"] as const) {
    answer = refusal;
    expect(await message(await reset())).toContain("unchanged");
  }
  expect(h.core.auth.pinEnabled).toBe(true);
});

test("opens one box at a time", async () => {
  await setPin();
  const box = Promise.withResolvers<Answer>();
  windows = () => box.promise;
  const first = reset();
  while (asked === 0) await Bun.sleep(5);
  const second = await reset();
  expect(second.status).toBe(409);
  expect(await message(second)).toContain("already open");
  box.resolve("cancelled");
  expect((await first).status).toBe(403);
  expect(asked).toBe(1);
});

test("asks Windows three times in a quarter of an hour at most", async () => {
  await setPin();
  answer = "cancelled";
  for (let i = 0; i < 3; i++) await reset();
  answer = "confirmed";
  const response = await reset();
  expect(response.status).toBe(429);
  expect(await message(response)).toContain("Try again in");
  expect(asked).toBe(3);
  h.restart();
  expect(() => h.core.auth.countResetPrompt()).toThrow("too often");
});

test("does not remove a PIN that was changed while the box was open", async () => {
  await setPin();
  windows = async () => {
    await h.core.auth.changePin({ currentPin: "1234", newPin: "5678" });
    return "confirmed";
  };
  expect((await reset()).status).toBe(409);
  await h.core.auth.requirePin("5678");
});
