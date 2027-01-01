/** The reset request is answered only when the Windows boxes are, so it must be able to wait. */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { createApp } from "../app.ts";
import { IDLE_TIMEOUT_S, listen } from "../serve.ts";
import { harness, type Harness } from "../testing.ts";
import type { Answer } from "./answer.ts";
import { LIMIT_MS } from "./ask.ts";

/** Longer than the 10 seconds Bun gives a request unless told otherwise. */
const WAIT_MS = 13_000;

let h: Harness;
beforeAll(async () => {
  h = harness();
  await h.core.auth.changePin({ newPin: "1234" });
});
afterAll(async () => {
  await h.stop();
});

/** The app's own listener, set up as `serve` does, asked to reset with a slow stand-in. */
async function slowReset(idleTimeout: number | undefined, waitMs: number, answer: Answer) {
  const server = listen(0, idleTimeout);
  if (!server) throw new Error("No port.");
  const port = server.port ?? 0;
  const app = createApp({
    core: h.core,
    webFiles: new Map(),
    port: () => port,
    control: {
      token: "control-token",
      openPage: () => {},
      trayStatus: () => ({ waiting: 0, unfinished: 0, tally: "unknown" }),
      quit: () => {},
    },
    confirm: async () => {
      await Bun.sleep(waitMs);
      return answer;
    },
  });
  server.reload({ fetch: app.fetch });
  const origin = `http://127.0.0.1:${port}`;
  const post = (path: string, headers: Record<string, string>, body?: string) =>
    fetch(`${origin}${path}`, {
      method: "POST",
      headers: { origin, ...headers },
      ...(body ? { body } : {}),
    });
  try {
    const signedIn = await post(
      "/api/session",
      {},
      JSON.stringify({ code: h.core.auth.createCode() }),
    );
    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0] ?? "";
    return (await post("/api/settings/pin/reset", { cookie })).status;
  } catch {
    return "cut off";
  } finally {
    await server.stop(true);
  }
}

test("the listener waits longer than a Windows box may stay open", async () => {
  expect(IDLE_TIMEOUT_S * 1000).toBeGreaterThan(LIMIT_MS);
  const [kept, cut] = await Promise.all([
    slowReset(undefined, WAIT_MS, "confirmed"),
    // Shows that the test would notice a listener that gives up.
    slowReset(1, 9000, "cancelled"),
  ]);
  expect(cut).toBe("cut off");
  expect(kept).toBe(200);
}, 30_000);
