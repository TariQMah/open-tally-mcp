/** Starts the real program: single instance, the bridge, and shutdown. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseArgs } from "./args.ts";
import { proofOf, readConnection, wasQuit, writeConnection } from "./connection.ts";

let dir: string;
let port: number;
const running: ReturnType<typeof start>[] = [];

function freePort(): number {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const found = probe.port ?? 0;
  void probe.stop(true);
  return found;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "otm-main-"));
  port = freePort();
});
afterEach(async () => {
  for (const child of running.splice(0)) {
    child.kill();
    await child.exited;
  }
  rmSync(dir, { recursive: true, force: true });
});

function start(...args: string[]) {
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "main.ts"), ...args], {
    env: { ...process.env, OTM_DATA_DIR: dir, OTM_PORT: String(port), OTM_NO_BROWSER: "1" },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  return child;
}

function launch(...args: string[]) {
  const child = start(...args);
  running.push(child);
  return child;
}

async function ready(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (readConnection(dir)?.port === port) return;
    await Bun.sleep(50);
  }
  throw new Error("The program did not start.");
}

test("arguments", () => {
  expect(parseArgs([])).toEqual({ name: "serve", background: false });
  expect(parseArgs(["serve", "--background"])).toEqual({ name: "serve", background: true });
  expect(parseArgs(["--background"])).toEqual({ name: "serve", background: true });
  expect(parseArgs(["mcp"])).toEqual({ name: "mcp" });
  expect(parseArgs(["tray"])).toEqual({ name: "tray" });
  expect(parseArgs(["--nope"]).name).toBe("invalid");
});

test("two background starts at once leave one running, the other exits quietly", async () => {
  const pair = [launch("--background"), launch("--background")];
  const first = await Promise.race(pair.map(async (p) => ({ p, code: await p.exited })));
  expect(first.code).toBe(0);
  await ready();
  const winner = pair.find((p) => p !== first.p);
  expect(winner?.exitCode).toBeNull();
  expect(readConnection(dir)?.pid).toBe(winner?.pid ?? 0);
  expect((await fetch(`http://127.0.0.1:${port}/api/health`)).ok).toBe(true);
}, 30_000);

test("a second start asks the running copy to open its page", async () => {
  const first = launch("--background");
  await ready();
  const second = launch();
  expect(await second.exited).toBe(0);
  first.kill("SIGTERM");
  await first.exited;
  const printed = await new Response(first.stdout).text();
  // One link from the background start (from source), one asked for by the second start.
  expect(printed.match(/Sign in: /g)).toHaveLength(2);
  // Windows ends a process outright, so only elsewhere can it tidy up after a signal.
  if (process.platform !== "win32") expect(readConnection(dir)).toBeNull();
}, 30_000);

test("a port used by another program gives a clear message", async () => {
  const other = Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("other") });
  const child = launch("--background");
  expect(await child.exited).toBe(1);
  expect(await new Response(child.stderr).text()).toContain("Another program is using port");
  await other.stop(true);
}, 30_000);

test("a second start sends nothing to a program that took over the port", async () => {
  const seen: string[] = [];
  // It passes the question on to somewhere that knows the key but listens on another port.
  const other = Bun.serve({
    hostname: "127.0.0.1",
    port,
    fetch: async (request) => {
      const url = new URL(request.url);
      seen.push(`${url.pathname} ${request.headers.get("authorization")} ${await request.text()}`);
      const nonce = url.searchParams.get("nonce") ?? "";
      return Response.json({ ok: true, proof: proofOf("k".repeat(43), port + 1, nonce) });
    },
  });
  // Left behind by an app that ended suddenly.
  writeConnection(
    {
      port,
      pid: 999_999,
      version: "1",
      mcpToken: "m".repeat(43),
      controlToken: "c".repeat(43),
      proofKey: "k".repeat(43),
    },
    dir,
  );
  const child = launch();
  expect(await child.exited).toBe(1);
  expect(await new Response(child.stderr).text()).toContain("Another program is using port");
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(["/api/prove null "]));
  await other.stop(true);
}, 30_000);

test("the bridge prints nothing but protocol and does not open the database", async () => {
  const bridge = launch("mcp");
  void bridge.stdin.end();
  expect(await bridge.exited).toBe(0);
  expect(await new Response(bridge.stdout).text()).toBe("");
  expect(await Bun.file(join(dir, "data.sqlite")).exists()).toBe(false);
}, 30_000);

test("the program answers MCP through the bridge", async () => {
  launch("--background");
  await ready();
  const bridge = launch("mcp");
  void bridge.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "Test app", version: "1" },
      },
    })}\n`,
  );
  void bridge.stdin.end();
  expect(await bridge.exited).toBe(0);
  const [line = ""] = (await new Response(bridge.stdout).text()).split("\n");
  expect(JSON.parse(line)).toMatchObject({
    id: 1,
    result: { serverInfo: { name: "open-tally-mcp" } },
  });
}, 30_000);

// Velopack waits for these, so they must end without starting the program.
test("a Velopack hook exits at once, silently and without opening anything", async () => {
  const hook = launch("--veloapp-obsolete", "1.0.0");
  expect(await hook.exited).toBe(0);
  expect(await new Response(hook.stdout).text()).toBe("");
  expect(await Bun.file(join(dir, "data.sqlite")).exists()).toBe(false);
}, 30_000);

test("Quit stops the program and is remembered until the next start", async () => {
  const first = launch("--background");
  await ready();
  const found = readConnection(dir);
  const headers = { Authorization: `Bearer ${found?.controlToken}` };
  const status = await fetch(`http://127.0.0.1:${port}/control/tray`, { headers });
  expect(await status.json()).toEqual({ waiting: 0, unfinished: 0, tally: "unknown" });
  await fetch(`http://127.0.0.1:${port}/control/quit`, { method: "POST", headers });
  expect(await first.exited).toBe(0);
  expect(readConnection(dir)).toBeNull();
  expect(wasQuit(dir)).toBe(true);
  launch("--background");
  await ready();
  expect(wasQuit(dir)).toBe(false);
}, 30_000);
