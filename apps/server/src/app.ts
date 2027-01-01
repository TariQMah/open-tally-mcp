import { Hono } from "hono";

import { sameSecret } from "./auth.ts";
import type { Connect } from "./connect/service.ts";
import { NonceSchema, PROOF_PATH, proofOf } from "./connection.ts";
import type { Core } from "./core.ts";
import { createApi } from "./http/api.ts";
import { errorResponse } from "./http/errors.ts";
import { limitBody, safeHeaders, sameSiteOnly, type Allowed } from "./http/security.ts";
import { PageSchema, type Page, type TrayStatus } from "./tray/view.ts";
import type { Updater } from "./update/updater.ts";
import { serveWebFile, type WebFiles } from "./web.ts";
import { confirmWithWindows, type Confirm } from "./windows-confirm/ask.ts";
import { PinReset } from "./windows-confirm/reset.ts";

export interface AppOptions extends Allowed {
  core: Core;
  webFiles: WebFiles;
  /** The MCP routes, mounted at /mcp. */
  mcp?: Hono;
  /** For a second start of the program and for the icon near the clock. */
  control: {
    token: string;
    /** Answers the question of whether this listener is the app. */
    proofKey?: string;
    openPage(page: Page): void;
    /** What the icon shows. */
    trayStatus(): TrayStatus;
    /** Stops the program, after the reply has left. */
    quit(): void;
  };
  note?(message: string): void;
  /** Updates and starting at sign-in. */
  updates?: Updater;
  /** The Connect buttons. Tests pass their own, so that no real settings are reached. */
  connect?: Connect;
  /** How Windows is asked who is there. Tests pass a stand-in. */
  confirm?: Confirm;
  /** Aborts when the app stops, which closes an open Windows box. */
  closing?: AbortSignal;
}

const bearer = (header: string | undefined): string =>
  /^Bearer (\S+)$/i.exec(header ?? "")?.[1] ?? "";

export function createApp(options: AppOptions): Hono {
  const { core, webFiles, mcp, control, note } = options;
  const app = new Hono();
  app.onError((failure, c) => errorResponse(failure, c, note));
  app.use("*", safeHeaders, sameSiteOnly(options), limitBody);

  // Asked before any token is sent, so it needs none. It answers nothing but this.
  const { proofKey } = control;
  if (proofKey !== undefined) {
    app.get(PROOF_PATH, (c) => {
      const nonce = NonceSchema.safeParse(c.req.query("nonce"));
      if (!nonce.success) return c.json({ error: { message: "Not found." } }, 404);
      return c.json({ proof: proofOf(proofKey, options.port(), nonce.data) });
    });
  }

  app.use("/control/*", async (c, next) => {
    if (!sameSecret(bearer(c.req.header("authorization")), control.token)) {
      return c.json({ error: { message: "Not allowed." } }, 401);
    }
    return next();
  });
  app.post("/control/open", (c) => {
    const page = PageSchema.safeParse(c.req.query("page") ?? "home");
    if (!page.success) return c.json({ error: { message: "There is no such page." } }, 400);
    control.openPage(page.data);
    // "Check for updates" on the icon's menu: the page shows how the check goes.
    if (page.data === "updates") void options.updates?.check(true);
    return c.json({ ok: true });
  });
  app.get("/control/tray", (c) => c.json(control.trayStatus()));
  app.post("/control/quit", (c) => {
    control.quit();
    return c.json({ ok: true });
  });
  app.all("/control/*", (c) => c.json({ error: { message: "Not found." } }, 404));

  // Checked here as well as by the MCP routes, so that neither can forget it.
  app.use("/mcp/*", async (c, next) => {
    if (!core.auth.verifyMcpToken(bearer(c.req.header("authorization")))) {
      return c.json({ error: { message: "The access token is missing or wrong." } }, 401);
    }
    return next();
  });
  if (mcp) app.route("/mcp", mcp);
  app.all("/mcp/*", (c) => c.json({ error: { message: "Not found." } }, 404));

  const confirm = options.confirm ?? confirmWithWindows;
  const pinReset = new PinReset(core.auth, core.settings, confirm, options.closing);
  app.route("/api", createApi(core, pinReset, options.updates, options.connect));
  app.get("*", (c) => serveWebFile(webFiles, c.req.path) ?? c.text("Not found.", 404));

  return app;
}
