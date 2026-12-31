import { expect, test } from "bun:test";

import { HealthResponseSchema } from "@otm/shared";

import { createApp } from "./app.ts";
import { embeddedWebFiles } from "./web.ts";

test("health check answers and unknown API paths do not serve the web page", async () => {
  const app = createApp(new Map([["/index.html", new Blob(["page"])]]));

  const health = await app.request("/api/health");
  expect(health.status).toBe(200);
  expect(HealthResponseSchema.parse(await health.json()).ok).toBe(true);

  expect((await app.request("/api/nothing")).status).toBe(404);
  expect((await app.request("/approvals")).status).toBe(200);
  expect((await app.request("/missing.js")).status).toBe(404);
});

test.each(["dist/", "web/dist/"])("finds web files embedded under %p", (prefix) => {
  const files = embeddedWebFiles([new File(["js"], `${prefix}assets/a.js`), new Blob(["other"])]);
  expect([...files.keys()]).toEqual(["/assets/a.js"]);
});
