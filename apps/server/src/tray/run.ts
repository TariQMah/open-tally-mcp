/**
 * The `tray` command: the icon near the clock, in a process of its own so that a fault in it cannot
 * stop an entry being posted. It belongs to the background process that was running when it
 * started, talks to it through the control routes, and ends when that one does.
 */
import { tmpdir } from "node:os";

import { proveListener, readConnection, type Connection } from "../connection.ts";
import { logFile } from "../logfile.ts";
import { dataDir } from "../paths.ts";
import { BUILD } from "../update/build.ts";
import { TrayController, type Server } from "./controller.ts";
import { TrayStatusSchema } from "./view.ts";
import { onlyIcon, windowsShell } from "./windows-shell.ts";

const POLL_MS = 2000;

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The background process that `first` describes. */
export function trayServer(
  first: Connection,
  read: () => Connection | null,
  alive: (pid: number) => boolean = processAlive,
): Server {
  async function ask(path: string, method: "GET" | "POST"): Promise<Response> {
    // The token goes only to a listener that has shown it is the app.
    if ((await proveListener(first)) !== "ours") throw new Error("Not the app.");
    const response = await fetch(`http://127.0.0.1:${first.port}${path}`, {
      method,
      headers: { Authorization: `Bearer ${first.controlToken}` },
      signal: AbortSignal.timeout(2000),
      keepalive: false,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }
  return {
    status: async () => TrayStatusSchema.parse(await (await ask("/control/tray", "GET")).json()),
    open: async (page) => {
      await ask(`/control/open?page=${page}`, "POST");
    },
    quit: async () => {
      await ask("/control/quit", "POST");
      return true;
    },
    gone: () => read()?.pid !== first.pid || !alive(first.pid),
  };
}

export async function runTray(): Promise<void> {
  if (process.platform !== "win32") return;
  const dir = dataDir();
  // Not the folder it was started from, which an update or uninstall must be able to remove.
  try {
    process.chdir(dir);
  } catch {
    process.chdir(tmpdir());
  }
  const note = logFile(dir);
  if (!onlyIcon(BUILD.appId)) return;
  // Read only now: waiting for an earlier icon may have taken a while.
  const first = readConnection(dir);
  if (!first) return;
  const server = trayServer(first, () => readConnection(dir));
  if (server.gone()) return;

  const { promise: closed, resolve } = Promise.withResolvers<void>();
  const failed = (failure: unknown): void =>
    note(`The icon near the clock failed (${failure instanceof Error ? failure.name : "error"}).`);
  // The shell's events need the controller, and the controller needs the shell.
  let controller: TrayController | undefined = undefined;
  const shell = await windowsShell(BUILD.appId, (event) => controller?.handle(event), failed);
  controller = new TrayController({
    shell,
    server: {
      ...server,
      open: (page) => {
        shell.allowForeground();
        return server.open(page);
      },
    },
    exit: resolve,
    // Install tests follow the icon through the log.
    ...(BUILD.quiet
      ? {
          trace: (line: string) => {
            const drawn = /^(added|changed) yes/.test(line) ? ` (${shell.differingPixels()})` : "";
            note(`Icon ${line}${drawn}`);
          },
        }
      : {}),
  });

  let busy = false;
  const tick = (): void => {
    if (busy) return;
    busy = true;
    controller
      .tick()
      .catch(failed)
      .finally(() => {
        busy = false;
      });
  };
  tick();
  const poll = setInterval(tick, POLL_MS);
  await closed;
  clearInterval(poll);
}
