/** How the bridge copy starts the installed program, waiting out an update first. */
import { existsSync } from "node:fs";

import { spawnOutsideTree, type BridgeOptions } from "../mcp/bridge.ts";
import { dataDir } from "../paths.ts";
import { isInstalling } from "./files.ts";
import { installedExe, launchFile } from "./locations.ts";

export function bridgeStart(): BridgeOptions {
  const data = dataDir();
  // Whether this copy belongs to an installation, not whether the program is there right now:
  // during an update it is not, and the copy must never run as the background app itself.
  if (!Bun.isStandaloneExecutable || !existsSync(launchFile(data))) return {};
  let waiting = false;
  const start = (): void => {
    // The updater starts the new version itself; starting the old one would get in its way.
    const exe = isInstalling(data) ? null : installedExe(data);
    if (exe === null) {
      if (!waiting) {
        waiting = true;
        setTimeout(() => {
          waiting = false;
          start();
        }, 500);
      }
      return;
    }
    // Outside the bridge's process tree, which an AI app may end. A second copy exits quietly, so
    // starting one too many does no harm.
    spawnOutsideTree([exe, "--background"]);
  };
  // Long enough for an install on a slow PC.
  return { start, startTimeoutMs: 90_000 };
}
