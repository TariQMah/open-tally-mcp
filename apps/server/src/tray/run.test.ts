/** The icon's requests against the real background process. */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readConnection } from "../connection.ts";
import { trayServer } from "./run.ts";

const dir = mkdtempSync(join(tmpdir(), "otm-tray-"));
const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
const port = probe.port ?? 0;
void probe.stop(true);
const app = Bun.spawn([process.execPath, join(import.meta.dir, "../main.ts"), "--background"], {
  env: { ...process.env, OTM_DATA_DIR: dir, OTM_PORT: String(port), OTM_NO_BROWSER: "1" },
  stdout: "pipe",
  stderr: "ignore",
});

afterEach(async () => {
  app.kill();
  await app.exited;
  rmSync(dir, { recursive: true, force: true });
});

test("it reads the status, opens a page, and notices that the process has gone", async () => {
  for (let i = 0; i < 200 && !readConnection(dir); i++) await Bun.sleep(50);
  const first = readConnection(dir);
  if (!first) throw new Error("The program did not start.");
  const server = trayServer(first, () => readConnection(dir));
  expect(server.gone()).toBe(false);
  expect(await server.status()).toEqual({ waiting: 0, unfinished: 0, tally: "unknown" });
  await server.open("updates");
  app.kill("SIGKILL");
  await app.exited;
  expect(server.gone()).toBe(true);
  await expect(server.status()).rejects.toThrow();
  expect(await new Response(app.stdout).text()).toContain("/settings?section=updates#code=");
}, 30_000);

test("nothing is sent to, or believed from, a program that took over the port", async () => {
  const seen: string[] = [];
  const other = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => {
      seen.push(`${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
      return Response.json({ waiting: 9, unfinished: 0, tally: "connected" });
    },
  });
  const first = {
    port: other.port ?? 0,
    pid: process.pid,
    version: "1",
    mcpToken: "m".repeat(43),
    controlToken: "c".repeat(43),
    proofKey: "k".repeat(43),
  };
  const server = trayServer(first, () => first);
  await expect(server.status()).rejects.toThrow();
  await expect(server.open("home")).rejects.toThrow();
  await expect(server.quit()).rejects.toThrow();
  expect(seen).toEqual(Array.from({ length: 3 }, () => "/api/prove null"));
  await other.stop(true);
});
