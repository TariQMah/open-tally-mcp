/** Where the program is installed, and the copy that AI apps start. */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { z } from "zod";

import { dataDir } from "../paths.ts";
import { EXE_NAME } from "./build.ts";

export interface Install {
  /** `%LOCALAPPDATA%\<app id>`: Velopack's folder, replaced by updates and removed by uninstall. */
  root: string;
  current: string;
  exe: string;
  updateExe: string;
}

/** `null` from source, or for an EXE that was not installed. */
export function findInstall(exe: string = process.execPath): Install | null {
  const current = dirname(exe);
  const root = dirname(current);
  const updateExe = join(root, "Update.exe");
  if (!existsSync(updateExe) || !existsSync(join(current, "sq.version"))) return null;
  return { root, current, exe, updateExe };
}

/**
 * AI apps start this copy, never the installed EXE: Velopack's updater ends every process running
 * from the install folder, which would break the AI app's connection.
 */
export const bridgeDir = (data: string = dataDir()): string => join(data, "bin");
export const bridgeExe = (data: string = dataDir()): string => join(bridgeDir(data), EXE_NAME);
/** Tells the copy where the installed program is. */
export const launchFile = (data: string = dataDir()): string =>
  join(bridgeDir(data), "launch.json");

const LaunchSchema = z.object({ exe: z.string().min(1) });

export function installedExe(data: string = dataDir()): string | null {
  try {
    const { exe } = LaunchSchema.parse(JSON.parse(readFileSync(launchFile(data), "utf8")));
    return existsSync(exe) ? exe : null;
  } catch {
    return null;
  }
}

/** What an AI app should be told to start. For the Connect buttons. */
export function bridgeCommand(): { command: string; args: string[] } {
  if (!Bun.isStandaloneExecutable) {
    return { command: process.execPath, args: [join(import.meta.dir, "../main.ts"), "mcp"] };
  }
  const copy = bridgeExe();
  return { command: existsSync(copy) ? copy : process.execPath, args: ["mcp"] };
}
