/**
 * Velopack starts the installed EXE with `--veloapp-<event> <version>` during install, update and
 * uninstall, waits a few seconds (30 at install, 15 at update) and expects it to exit. That is all
 * its own library does for these, so they are handled here without loading it.
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";

import { removeConnectionFile } from "../connection.ts";
import { showMessage } from "../desktop.ts";
import { dataDir } from "../paths.ts";
import { refreshBridge } from "./bridge-copy.ts";
import { BUILD } from "./build.ts";
import { readPreferences } from "./files.ts";
import { bridgeDir, findInstall } from "./locations.ts";
import { forgetStartAtLogin, setStartAtLogin } from "./startup.ts";
import { powershell } from "./windows.ts";

export const isHook = (args: readonly string[]): boolean =>
  args[0]?.startsWith("--veloapp-") ?? false;

/** Ends the bridges AI apps still have open, so that the folder can be removed. */
const STOP_BRIDGES =
  "Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($env:OTM_DIR + '\\', " +
  "[StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force; Start-Sleep -Milliseconds 500";

/** The icon looks every two seconds. */
const ICON_CLOSE_MS = 3000;

export async function runHook(event: string): Promise<void> {
  const data = dataDir();
  // Velopack starts hooks in the folder it is about to replace or remove, and a message box left
  // open by the uninstall would keep that folder in use.
  process.chdir(tmpdir());
  if (event === "--veloapp-install" || event === "--veloapp-updated") {
    const install = findInstall();
    if (!install) return;
    await setStartAtLogin(readPreferences(data).startAtLogin, install.exe);
    refreshBridge(data, install.exe);
  } else if (event === "--veloapp-uninstall") {
    await forgetStartAtLogin();
    // Velopack ends the app by force, which leaves its address and access tokens behind. Without
    // them the icon near the clock removes itself; forced to end, it would stay until pointed at.
    removeConnectionFile(data);
    await Bun.sleep(ICON_CLOSE_MS);
    await powershell(STOP_BRIDGES, { OTM_DIR: bridgeDir(data) });
    rmSync(bridgeDir(data), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    // Settings and the log stay, for a later install and because they are the user's records.
    if (!BUILD.quiet) {
      showMessage(
        `Open Tally MCP is being removed. Your settings and log are kept in ${data}. ` +
          "Delete that folder if you do not want them.",
      );
    }
  }
}
