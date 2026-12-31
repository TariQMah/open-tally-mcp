/** Where the app keeps its files. */
import { homedir } from "node:os";
import { join } from "node:path";

import { BUILD } from "./update/build.ts";

/** `OTM_DATA_DIR` overrides the folder, for development and tests. */
export function dataDir(env: Record<string, string | undefined> = process.env): string {
  if (env.OTM_DATA_DIR) return env.OTM_DATA_DIR;
  if (process.platform === "win32") {
    return join(env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), BUILD.dataFolder);
  }
  return join(env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), BUILD.dataFolder);
}
