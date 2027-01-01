import { afterEach, beforeEach, expect, test } from "bun:test";

import {
  ApiErrorSchema,
  ConnectActionResponseSchema,
  ConnectClientsResponseSchema,
  ConnectTestResponseSchema,
} from "@otm/shared";
import type { Hono } from "hono";

import { createApp } from "../app.ts";
import { harness, PORT, type Harness } from "../testing.ts";
import { Connect } from "./service.ts";
import { pc, type Pc } from "./testing.ts";

const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://${HOST}`;
const PI = ".pi/agent/mcp.json";

let h: Harness;
let machine: Pc;
let app: Hono;
let cookie: string;

interface Call {
  method?: string;
  headers?: Record<string, string | undefined>;
}

async function call(path: string, options: Call = {}): Promise<Response> {
  const method = options.method ?? "GET";
  const headers = Object.entries({
    host: HOST,
    origin: method === "GET" ? undefined : ORIGIN,
    cookie,
    ...options.headers,
  }).filter((header): header is [string, string] => header[1] !== undefined);
  return app.request(path, { method, headers });
}

beforeEach(async () => {
  h = harness();
  machine = pc();
  app = createApp({
    core: h.core,
    webFiles: new Map(),
    port: () => PORT,
    control: {
      token: "control-token",
      openPage: () => undefined,
      trayStatus: () => ({ waiting: 0, unfinished: 0, tally: "unknown" }),
      quit: () => undefined,
    },
    connect: new Connect(machine.env),
  });
  const signedIn = await app.request("/api/session", {
    method: "POST",
    headers: { host: HOST, origin: ORIGIN },
    body: JSON.stringify({ code: h.core.auth.createCode() }),
  });
  cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
});
afterEach(async () => {
  await h.stop();
  machine.remove();
});

test("the page lists the apps, connects one and disconnects it", async () => {
  machine.write(PI, "{}\n");
  const list = ConnectClientsResponseSchema.parse(await (await call("/api/connect")).json());
  expect(list.clients.find((c) => c.id === "pi")).toMatchObject({
    installed: true,
    connected: false,
    canAutoConnect: true,
  });
  const cursor = list.clients.find((c) => c.id === "cursor")!;
  expect(cursor.canAutoConnect).toBe(false);
  expect(cursor.snippet).toContain("mcpServers");

  const connected = await call("/api/connect/pi", { method: "POST" });
  expect(ConnectActionResponseSchema.parse(await connected.json()).client.connected).toBe(true);
  expect(machine.read(PI)).toContain("open-tally");

  const gone = await call("/api/connect/pi", { method: "DELETE" });
  expect(ConnectActionResponseSchema.parse(await gone.json()).client.connected).toBe(false);
  expect(machine.read(PI)).not.toContain("open-tally");
});

test("problems come back as plain text", async () => {
  const missing = await call("/api/connect/nothing", { method: "POST" });
  expect(missing.status).toBe(404);
  expect(ApiErrorSchema.parse(await missing.json()).error.message).toBe(
    "That AI app is not known.",
  );
  const manual = await call("/api/connect/cursor", { method: "POST" });
  expect(manual.status).toBe(400);
  expect((await manual.json()) as unknown).toMatchObject({
    error: { message: "Cursor is set up by hand. Follow the steps shown." },
  });
  machine.write(PI, "{ not json");
  expect((await call("/api/connect/pi", { method: "POST" })).status).toBe(400);
  expect(machine.read(PI)).toBe("{ not json");
  expect((await call("/api/connect/nothing/test", { method: "POST" })).status).toBe(404);
  machine.write(PI, "{}\n");
  const tested = await call("/api/connect/pi/test", { method: "POST" });
  expect(ConnectTestResponseSchema.parse(await tested.json()).message).toContain(
    "Press Connect first",
  );
});

test("only the signed-in page on this PC can use the buttons", async () => {
  machine.write(PI, "{}\n");
  const changes: [string, string][] = [
    ["POST", "/api/connect/pi"],
    ["DELETE", "/api/connect/pi"],
    ["POST", "/api/connect/pi/test"],
  ];
  for (const [method, path] of [["GET", "/api/connect"] as const, ...changes]) {
    expect((await call(path, { method, headers: { cookie: undefined } })).status).toBe(401);
    expect((await call(path, { method, headers: { host: "evil.example" } })).status).toBe(403);
    expect((await call(path, { method, headers: { origin: "http://127.0.0.1:1" } })).status).toBe(
      403,
    );
  }
  for (const [method, path] of changes) {
    expect((await call(path, { method, headers: { origin: undefined } })).status).toBe(403);
  }
  expect(machine.read(PI)).toBe("{}\n");
});
