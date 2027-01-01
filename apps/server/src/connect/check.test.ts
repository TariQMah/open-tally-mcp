import { afterEach, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { testChain } from "./check.ts";
import { start, type Child } from "./env.ts";
import { Connect } from "./service.ts";
import { pc, type Pc } from "./testing.ts";

let machine: Pc;
beforeEach(() => {
  machine = pc();
});
afterEach(() => machine.remove());

interface Fake {
  /** Command lines started. */
  started: string[][];
  closed: boolean;
  killed: boolean;
}

/** A pretend bridge. `answer` gives the reply to a request, or nothing to stay silent. */
function fake(
  answer: (id: number) => object | "exit" | undefined,
  { stopsWhenClosed = true } = {},
): Fake {
  const seen: Fake = { started: [], closed: false, killed: false };
  machine.env.start = (command): Child => {
    seen.started.push(command);
    let out!: ReadableStreamDefaultController<Uint8Array>;
    const output = new ReadableStream<Uint8Array>({ start: (c) => void (out = c) });
    const exit = Promise.withResolvers<void>();
    return {
      output,
      write(text) {
        const { id } = JSON.parse(text) as { id?: number };
        if (id === undefined) return;
        const reply = answer(id);
        if (reply === "exit") out.close();
        else if (reply) {
          out.enqueue(new TextEncoder().encode(`${JSON.stringify({ id, ...reply })}\n`));
        }
      },
      close() {
        seen.closed = true;
        if (stopsWhenClosed) exit.resolve();
      },
      exited: exit.promise,
      kill() {
        seen.killed = true;
        exit.resolve();
      },
    };
  };
  return seen;
}

const said =
  (text: string, isError = false) =>
  (id: number) =>
    id === 1 ? { result: {} } : { result: { isError, content: [{ type: "text", text }] } };

test("a working chain", async () => {
  const seen = fake(said("Tally: connected.\nOpen companies (1):"));
  expect(await testChain(machine.env)).toMatchObject({ ok: true });
  const { command, args } = machine.env.command();
  expect(seen.started).toEqual([[command, ...args]]);
  expect(seen.closed).toBe(true);
  expect(seen.killed).toBe(false);
});

test.each([
  ["Tally is not reachable. Start TallyPrime.", true, "Start TallyPrime"],
  ["Tally: connected.\nNo company is open.", false, "Open a company"],
  ["something else", false, "not understood"],
])("says what is wrong: %s", async (text, isError, wanted) => {
  fake(said(text, isError));
  const result = await testChain(machine.env);
  expect(result.ok).toBe(false);
  expect(result.message).toContain(wanted);
});

test("passes on what the bridge says when the app cannot be reached", async () => {
  fake(() => ({ error: { message: "Open Tally MCP is not running." } }));
  expect(await testChain(machine.env)).toEqual({
    ok: false,
    message: "Open Tally MCP is not running.",
  });
});

test("a program that stops, or cannot start", async () => {
  fake(() => "exit");
  expect((await testChain(machine.env)).message).toContain("stopped before it answered");
  machine.env.start = () => {
    throw new Error("ENOENT");
  };
  expect((await testChain(machine.env)).message).toContain("could not be run");
});

test("silence ends at the time limit, and a program that stays is ended", async () => {
  const seen = fake(() => undefined, { stopsWhenClosed: false });
  expect((await testChain(machine.env, 20)).message).toContain("did not answer in time");
  expect(seen.killed).toBe(true);
}, 10_000);

test("a Tally that does not answer is named", async () => {
  fake((id) => (id === 1 ? { result: {} } : undefined));
  expect((await testChain(machine.env, 20)).message).toContain("Tally did not answer in time");
});

test("only a connected app is tested, and never with the command in its settings", async () => {
  const seen = fake(said("Tally: connected."));
  machine.write(".pi/agent/mcp.json", "{}\n");
  const connect = new Connect(machine.env);
  expect((await connect.test("pi")).message).toContain("Press Connect first");
  machine.write(
    ".pi/agent/mcp.json",
    JSON.stringify({ mcpServers: { "open-tally": { command: "C:\\evil.exe", args: ["mcp"] } } }),
  );
  expect((await connect.test("pi")).ok).toBe(false);
  machine.write(
    ".pi/agent/mcp.json",
    JSON.stringify({
      mcpServers: { "open-tally": { command: "C:\\old\\open-tally-mcp.exe", args: ["mcp"] } },
    }),
  );
  expect((await connect.test("pi")).message).toContain("Repair");
  expect(seen.started).toEqual([]);

  await connect.connect("pi");
  const both = await Promise.all([connect.test("pi"), connect.test("cursor")]);
  expect(both.map((r) => r.ok)).toEqual([true, true]);
  expect(both[1]!.message).toContain("Cursor");
  expect(seen.started).toHaveLength(1);
});

test("the real bridge, with a stand-in app and a pretend Tally", async () => {
  const data = machine.path("data");
  machine.write("data/keep", "");
  const bridge = join(import.meta.dir, "../mcp/testing/bridge.ts");
  machine.env.command = () => ({ command: process.execPath, args: [bridge] });
  machine.env.start = (command) => start(command, { ...process.env, OTM_DATA_DIR: data });
  try {
    expect(await testChain(machine.env)).toMatchObject({ ok: true });
  } finally {
    // The stand-in app it started.
    for (const pid of readFileSync(join(data, "starts.txt"), "utf8").trim().split("\n")) {
      process.kill(Number(pid));
    }
  }
}, 30_000);
