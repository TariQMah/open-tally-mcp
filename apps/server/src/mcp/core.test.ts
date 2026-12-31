/** The tools against the real change service and database, with FakeTally. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { FakeTally } from "@otm/tally/fake";
import { Hono } from "hono";

import { createCore, type Core } from "../core.ts";
import { createMcpRoutes } from "./index.ts";
import { addEntries, TODAY } from "./testing/context.ts";

const folder = mkdtempSync(join(tmpdir(), "otm-mcp-core-"));
const fake = new FakeTally();
let core: Core;
let server: ReturnType<typeof Bun.serve>;
const client = new Client({ name: "core-test", version: "1" });

beforeAll(async () => {
  addEntries(fake);
  core = createCore({ dataDir: folder, port: () => 47800, tallyTimeoutMs: 5000 });
  core.settings.update({ tally: { host: "127.0.0.1", port: fake.start() } });
  const app = new Hono().route("/mcp", createMcpRoutes(core.context, { today: () => TODAY }));
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${core.auth.mcpToken}` } },
    }),
  );
});

afterAll(async () => {
  await client.close();
  await server.stop(true);
  await core.close();
  await fake.stop();
  rmSync(folder, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown>): Promise<string> {
  const result = await client.callTool({ name, arguments: args });
  return result.content.map((c) => (c.type === "text" ? c.text : "")).join("");
}
const draftId = (text: string): string => /Draft id: (\S+)/.exec(text)![1]!;
async function approve(text: string): Promise<string> {
  const draft = await core.changes.approve(draftId(text), 1);
  return call("get_draft", { id: draft.id });
}
const entry = async (ledger: string): Promise<string> =>
  /id (\d{4}-\d\d-\d\d:\w{8})/.exec(await call("search_vouchers", { ledger }))![1]!;

test("a draft reaches Tally only when approved; then edit, ledger and delete", async () => {
  const saved = await call("save_voucher", {
    type: "payment",
    date: "2 May 2026",
    debit_ledger: "वेतन खाता",
    credit_ledger: "HDFC Bank A/c",
    amount: "12,000",
    payment_method: "neft",
  });
  expect(saved).toStartWith("DRAFT SAVED");
  expect(saved).toContain("http://127.0.0.1:47800/approvals");
  expect(fake.vouchers).toHaveLength(2);
  expect(await approve(saved)).toContain("POSTED. The entry is ADDED");
  expect(fake.vouchers).toHaveLength(3);

  const id = await entry("वेतन खाता");
  expect(await approve(await call("save_voucher", { id, amount: 12500 }))).toContain("POSTED");
  expect(await call("get_voucher", { id })).toContain("₹12,500.00");

  const created = await call("save_master", {
    action: "create",
    name: "Office Tea",
    group: "Indirect Expenses",
  });
  expect(await approve(created)).toContain("POSTED");
  const changed = await call("save_master", {
    action: "change",
    name: "Office Tea",
    new_name: "Tea & <Snacks>",
  });
  expect(await approve(changed)).toContain("POSTED");
  expect(await call("find_master", { query: "Tea & <Snacks>" })).toContain("— exact");

  expect(await approve(await call("delete_entry", { id }))).toContain("POSTED");
  expect(fake.vouchers).toHaveLength(2);
}, 30_000);

test("direct mode posts at once, and a suggested note waits for the user", async () => {
  core.settings.update({ mode: "direct" });
  const posted = await call("save_voucher", {
    type: "contra",
    date: "2026-05-02",
    debit_ledger: "Cash",
    credit_ledger: "HDFC Bank A/c",
    amount: 500,
  });
  expect(posted).toStartWith("POSTED. The entry is ADDED to Tally.");

  await call("suggest_company_note", { note: "Tea goes to Office Tea." });
  expect(await call("tally_status", {})).not.toContain("Tea goes to");
}, 30_000);
