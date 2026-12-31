/** The background process. */
import { join } from "node:path";

import type { Hono } from "hono";

import { createApp } from "./app.ts";
import { newToken } from "./auth.ts";
import type { AppContext } from "./changes/types.ts";
import { readConnection, removeConnection, writeConnection } from "./connection.ts";
import { createCore, type Core } from "./core.ts";
import { DatabaseError } from "./db/open.ts";
import { openBrowser, showMessage } from "./desktop.ts";
import { MAX_BODY_BYTES } from "./http/security.ts";
import { logFile } from "./logfile.ts";
import { dataDir } from "./paths.ts";
import { VERSION } from "./version.ts";
import { embeddedWebFiles, loadWebFiles } from "./web.ts";

const DEFAULT_PORT = 47800;
const DAY = 24 * 60 * 60 * 1000;
const UNKNOWN_CHECK_MS = 60_000;
/** How long a second start waits for the first to be ready. */
const OTHER_COPY_WAIT_MS = 15_000;

export interface ServeOptions {
  background: boolean;
  mcpRoutes?: (context: AppContext) => Hono;
}

class StartError extends Error {}

function port(): number {
  const value = Number(process.env.OTM_PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new StartError("OTM_PORT must be a port number.");
  }
  return value;
}

/** For development and tests: print the sign-in link and do not touch the desktop. */
const headless = (): boolean => Boolean(process.env.OTM_NO_BROWSER);

export async function serve(options: ServeOptions): Promise<void> {
  const dir = dataDir();
  const note = logFile(dir);
  try {
    await start(dir, note, options);
  } catch (failure) {
    const message =
      failure instanceof StartError || failure instanceof DatabaseError
        ? failure.message
        : `Open Tally MCP could not start (${failure instanceof Error ? failure.message : "unknown"}).`;
    note(message);
    console.error(message);
    if (Bun.isStandaloneExecutable && !headless()) showMessage(message);
    process.exit(1);
  }
}

async function start(
  dir: string,
  note: (message: string) => void,
  { background, mcpRoutes }: ServeOptions,
): Promise<void> {
  const wanted = port();
  // Holding the port comes first: only the copy that has it may open and upgrade the database.
  const server = listen(wanted);
  if (server === null) {
    await handOver(dir, wanted, background);
    return;
  }

  let core: Core;
  try {
    core = createCore({ dataDir: dir, port: () => wanted, note });
    core.changes.recover();
    core.log.cleanUp(core.settings.get().logRetentionDays);
  } catch (failure) {
    await server.stop(true);
    throw failure;
  }

  const link = (): string => `http://127.0.0.1:${wanted}/#code=${core.auth.createCode()}`;
  const openPage = (): void => {
    const url = link();
    if (headless()) console.log(`Sign in: ${url}`);
    else openBrowser(url);
  };
  const controlToken = newToken();
  // In the EXE the built web page is embedded (see scripts/build-exe.ts).
  const webFiles = Bun.isStandaloneExecutable
    ? embeddedWebFiles(Bun.embeddedFiles)
    : loadWebFiles(join(import.meta.dir, "../../web/dist"));
  const devOrigin = Bun.isStandaloneExecutable ? undefined : process.env.OTM_DEV_ORIGIN;
  const app = createApp({
    core,
    webFiles,
    port: () => wanted,
    control: { token: controlToken, openPage },
    note,
    ...(devOrigin ? { devOrigin } : {}),
    ...(mcpRoutes ? { mcp: mcpRoutes(core.context) } : {}),
  });
  server.reload({ fetch: app.fetch });
  writeConnection(
    {
      port: wanted,
      pid: process.pid,
      version: VERSION,
      mcpToken: core.auth.mcpToken,
      controlToken,
    },
    dir,
  );
  note(`Started version ${VERSION} on port ${wanted}.`);
  console.log(`Open Tally MCP is running at http://127.0.0.1:${wanted}`);
  if (!background) openPage();
  // From source (development), the link is printed even without a browser.
  else if (!Bun.isStandaloneExecutable) console.log(`Sign in: ${link()}`);

  const inBackground = (work: () => Promise<void> | void): void => {
    Promise.resolve()
      .then(work)
      .catch((failure: unknown) => {
        note(`Background work failed: ${failure instanceof Error ? failure.name : "error"}.`);
      });
  };
  const lookUp = () => inBackground(() => core.changes.resolveUnknown());
  lookUp();
  setInterval(lookUp, UNKNOWN_CHECK_MS);
  setInterval(
    () => inBackground(() => core.log.cleanUp(core.settings.get().logRetentionDays)),
    DAY,
  );

  let stopping = false;
  const stop = async (): Promise<void> => {
    if (stopping) return;
    stopping = true;
    note("Stopping.");
    void server.stop();
    // A post that is cut off here is looked up in Tally at the next start.
    await Promise.race([core.changes.idle(), Bun.sleep(20_000)]);
    await server.stop(true);
    removeConnection(process.pid, dir);
    core.db.close();
    process.exit(0);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
    process.on(signal, () => void stop());
  }
}

/** `null` when something already has the port. */
function listen(wanted: number) {
  try {
    return Bun.serve({
      hostname: "127.0.0.1",
      port: wanted,
      maxRequestBodySize: MAX_BODY_BYTES,
      // Posting can wait a long while for Tally.
      idleTimeout: 255,
      fetch: () => new Response("Starting.", { status: 503 }),
    });
  } catch (failure) {
    const code = failure instanceof Error && "code" in failure ? failure.code : "";
    if (code === "EADDRINUSE") return null;
    throw failure;
  }
}

/** A second start: show the running copy's page, or say that the port is taken. */
async function handOver(dir: string, wanted: number, background: boolean): Promise<void> {
  const deadline = Date.now() + OTHER_COPY_WAIT_MS;
  while (Date.now() < deadline) {
    const running = readConnection(dir);
    if (running?.port === wanted) {
      try {
        const response = await fetch(
          `http://127.0.0.1:${wanted}${background ? "/api/health" : "/control/open"}`,
          {
            method: background ? "GET" : "POST",
            headers: { Authorization: `Bearer ${running.controlToken}` },
            signal: AbortSignal.timeout(2000),
          },
        );
        if (response.ok) return;
      } catch {
        // Still starting, or not ours.
      }
    }
    await Bun.sleep(200);
  }
  throw new StartError(
    `Another program is using port ${wanted}, so Open Tally MCP cannot start. Close that program ` +
      "and try again.",
  );
}
