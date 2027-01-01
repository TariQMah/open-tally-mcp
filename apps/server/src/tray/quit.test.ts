/** "Quit" while an entry is being sent to Tally: the post finishes before the program ends. */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { FakeTally } from "@otm/tally/fake";

import { readConnection } from "../connection.ts";
import { createCore } from "../core.ts";

const dir = mkdtempSync(join(tmpdir(), "otm-quit-"));
const fake = new FakeTally();
const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
const port = probe.port ?? 0;
void probe.stop(true);
const main = join(import.meta.dir, "../main.ts");
const env = {
  ...(process.env as Record<string, string>),
  OTM_DATA_DIR: dir,
  OTM_PORT: String(port),
  OTM_NO_BROWSER: "1",
};
const DELAY_MS = 2000;
let app: ReturnType<typeof Bun.spawn> | undefined;

afterEach(async () => {
  app?.kill();
  await app?.exited;
  await fake.stop();
  rmSync(dir, { recursive: true, force: true });
});

test("a post in progress finishes, and the AI app gets its answer", async () => {
  const core = createCore({ dataDir: dir, port: () => port });
  core.settings.update({ mode: "direct", tally: { host: "127.0.0.1", port: fake.start() } });
  core.db.close();
  app = Bun.spawn([process.execPath, main, "--background"], {
    env,
    stdout: "ignore",
    stderr: "ignore",
  });
  for (let i = 0; i < 200 && !readConnection(dir); i++) await Bun.sleep(50);
  const client = new Client({ name: "quit-test", version: "1" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [main, "mcp"], env }),
  );

  fake.faults.push({ on: "import", delayMs: DELAY_MS });
  const posting = client.callTool({
    name: "save_voucher",
    arguments: {
      company: fake.companyName,
      type: "payment",
      date: "1 Apr 2026",
      debit_ledger: "Rent",
      credit_ledger: "Cash",
      amount: 1500,
    },
  });
  const sent = () => fake.requests.some((xml) => xml.includes("<TALLYREQUEST>Import<"));
  for (let i = 0; i < 200 && !sent(); i++) await Bun.sleep(20);
  const asked = Date.now();
  const token = readConnection(dir)?.controlToken;
  await fetch(`http://127.0.0.1:${port}/control/quit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });

  expect(JSON.stringify((await posting).content)).toContain("POSTED");
  expect(await app.exited).toBe(0);
  expect(Date.now() - asked).toBeGreaterThan(DELAY_MS / 2);
  expect(fake.vouchers).toHaveLength(1);
  await client.close();
}, 60_000);
