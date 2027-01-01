/** After "Quit", routine messages from AI apps do not start the program again; real use does. */
import { expect, test } from "bun:test";

import { runBridge } from "./bridge.ts";

async function run(quit: boolean, messages: object[]) {
  let starts = 0;
  const replies: { id?: number; result?: unknown; error?: { message: string } }[] = [];
  await runBridge({
    input: new Blob(messages.map((m) => `${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`)).stream(),
    write: (line) => void replies.push(JSON.parse(line)),
    // Nothing listens: the program is not running.
    connection: () => null,
    quit: () => quit,
    start: () => void starts++,
    startTimeoutMs: 100,
  });
  return { starts, replies };
}

test("pings, notifications and the news channel leave a quit program alone", async () => {
  const { starts, replies } = await run(true, [
    { method: "notifications/cancelled", params: { requestId: 9 } },
    { method: "notifications/initialized" },
    { id: 1, method: "ping" },
    { id: 2, method: "subscriptions/listen" },
  ]);
  expect(starts).toBe(0);
  expect(replies).toHaveLength(2);
  expect(replies.find((r) => r.id === 1)?.result).toEqual({});
  expect(replies.find((r) => r.id === 2)?.error?.message).toContain("was quit");
});

test.each(["initialize", "tools/list", "tools/call"])(
  "%s starts a quit program again",
  async (method) => {
    expect((await run(true, [{ id: 1, method, params: {} }])).starts).toBe(1);
  },
);

test("without Quit any request starts it", async () => {
  expect((await run(false, [{ id: 1, method: "ping" }])).starts).toBe(1);
});
