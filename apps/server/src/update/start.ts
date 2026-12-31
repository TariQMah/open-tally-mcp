/** How the bridge copy starts the installed program, waiting out an update first. */
import { spawnOutsideTree, type BridgeOptions } from "../mcp/bridge.ts";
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
    // Outside the bridge's process tree, which an AI app may end. A second copy exits quietly, so
    // starting one too many does no harm.
    spawnOutsideTree([exe, "--background"]);
  };
  // Long enough for an install on a slow PC.
  return { start, startTimeoutMs: 90_000 };
}
