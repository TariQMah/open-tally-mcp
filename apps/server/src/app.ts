import type { HealthResponse } from "@otm/shared";
import { Hono } from "hono";

import { VERSION } from "./version.ts";
import { serveWebFile, type WebFiles } from "./web.ts";

export function createApp(webFiles: WebFiles): Hono {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true, version: VERSION } satisfies HealthResponse));
  app.all("/api/*", (c) => c.json({ error: { message: "Not found." } }, 404));
  app.get("*", (c) => serveWebFile(webFiles, c.req.path) ?? c.text("Not found.", 404));

  return app;
}
