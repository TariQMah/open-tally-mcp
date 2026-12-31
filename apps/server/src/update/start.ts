/** How the bridge copy starts the installed program, waiting out an update first. */
import { dirname } from "node:path";

import type { BridgeOptions } from "../mcp/bridge.ts";
import { dataDir } from "../paths.ts";
import { isInstalling } from "./files.ts";
import { installedExe } from "./locations.ts";

export function bridgeStart(): BridgeOptions {
  const data = dataDir();
  if (!Bun.isStandaloneExecutable || installedExe(data) === null) return {};
  let waiting = false;
  const start = (): void => {
    // The updater starts the new version itself; starting the old one would get in its way.
    if (isInstalling(data)) {
      if (!waiting) {
        waiting = true;
        setTimeout(() => {
          waiting = false;
          start();
        }, 500);
      }
      return;
    }
    const exe = installedExe(data);
    if (exe === null) return;
    // A second copy exits quietly, so starting one too many does no harm.
    Bun.spawn([exe, "--background"], {
      cwd: dirname(exe),
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      detached: true,
      windowsHide: true,
    }).unref();
  };
  // Long enough for an install on a slow PC.
  return { start, startTimeoutMs: 90_000 };
}
