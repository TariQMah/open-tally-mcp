import { Hono } from "hono";

import { sameSecret } from "./auth.ts";
import type { Connect } from "./connect/service.ts";
import type { Core } from "./core.ts";
import { createApi } from "./http/api.ts";
import { errorResponse } from "./http/errors.ts";
import { limitBody, safeHeaders, sameSiteOnly, type Allowed } from "./http/security.ts";
import type { Updater } from "./update/updater.ts";
import { serveWebFile, type WebFiles } from "./web.ts";

export interface AppOptions extends Allowed {
  core: Core;
  webFiles: WebFiles;
  /** The MCP routes, mounted at /mcp. */
  mcp?: Hono;
  /** Lets a second start of the program ask this one to open the page. */
  control: { token: string; openPage(): void };
  note?(message: string): void;
  /** Updates and starting at sign-in. */
  updates?: Updater;
  /** The Connect buttons. Tests pass their own, so that no real settings are reached. */
  connect?: Connect;
}

const bearer = (header: string | undefined): string =>
  /^Bearer (\S+)$/i.exec(header ?? "")?.[1] ?? "";

export function createApp(options: AppOptions): Hono {
  const { core, webFiles, mcp, control, note } = options;
  const app = new Hono();
  app.onError((failure, c) => errorResponse(failure, c, note));
  app.use("*", safeHeaders, sameSiteOnly(options), limitBody);

  app.post("/control/open", (c) => {
    if (!sameSecret(bearer(c.req.header("authorization")), control.token)) {
      return c.json({ error: { message: "Not allowed." } }, 401);
    }
    control.openPage();
    return c.json({ ok: true });
  });

  // Checked here as well as by the MCP routes, so that neither can forget it.
  app.use("/mcp/*", async (c, next) => {
    if (!core.auth.verifyMcpToken(bearer(c.req.header("authorization")))) {
      return c.json({ error: { message: "The access token is missing or wrong." } }, 401);
    }
    return next();
  });
  if (mcp) app.route("/mcp", mcp);
  app.all("/mcp/*", (c) => c.json({ error: { message: "Not found." } }, 404));

  app.route("/api", createApi(core, options.updates, options.connect));
  app.get("*", (c) => serveWebFile(webFiles, c.req.path) ?? c.text("Not found.", 404));

  return app;
}
