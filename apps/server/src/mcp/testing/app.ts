/** Test support: a stand-in for the background process, as the bridge finds it. */
import { appendFileSync } from "node:fs";
import { join } from "node:path";

import { Hono } from "hono";

import { PROOF_PATH, proofOf, writeConnection } from "../../connection.ts";
import { dataDir } from "../../paths.ts";
import { createMcpRoutes } from "../index.ts";
import { addEntries, testContext, TODAY, TOKEN } from "./context.ts";

const test = testContext();
addEntries(test.fake);
// Each start gets its own token, like the real app.
const token = `${TOKEN}-${process.pid}`;
test.ctx.verifyMcpToken = (given) => given === token;

const app = new Hono();
const proofKey = `${token}-proof`;
app.get(PROOF_PATH, (c) =>
  c.json({ proof: proofOf(proofKey, server.port ?? 0, c.req.query("nonce") ?? "") }),
);
app.route("/mcp", createMcpRoutes(test.ctx, { today: () => TODAY }));
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch, idleTimeout: 0 });

writeConnection({
  port: server.port ?? 0,
  pid: process.pid,
  version: "test",
  mcpToken: token,
  controlToken: token,
  proofKey,
});
appendFileSync(join(dataDir(), "starts.txt"), `${process.pid}\n`);
