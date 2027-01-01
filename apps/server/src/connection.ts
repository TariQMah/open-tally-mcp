/**
 * How another process of this app (the `mcp` bridge) finds the running background process. The file
 * lives in the user's own data folder and is rewritten at every start.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { dataDir } from "./paths.ts";

const ConnectionSchema = z.object({
  port: z.int().min(1).max(65535),
  pid: z.int().positive(),
  version: z.string(),
  /** Send as `Authorization: Bearer <mcpToken>` to `http://127.0.0.1:<port>/mcp`. */
  mcpToken: z.string().min(32),
  /** Lets a second start ask the running copy for a sign-in link. Not a web page session. */
  controlToken: z.string().min(32),
});
export type Connection = z.infer<typeof ConnectionSchema>;

const file = (dir: string): string => join(dir, "running.json");

/** `null` when the background process has not written one, or it cannot be read. */
export function readConnection(dir: string = dataDir()): Connection | null {
  try {
    const parsed = ConnectionSchema.safeParse(JSON.parse(readFileSync(file(dir), "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeConnection(connection: Connection, dir: string = dataDir()): void {
  writeFileSync(file(dir), JSON.stringify(connection), { mode: 0o600 });
}

/** Left by "Quit", so that an AI app's routine messages do not start the program again at once. */
const quitFile = (dir: string): string => join(dir, "quit");

export const markQuit = (dir: string = dataDir()): void => writeFileSync(quitFile(dir), "");
export const clearQuit = (dir: string = dataDir()): void => rmSync(quitFile(dir), { force: true });
export const wasQuit = (dir: string = dataDir()): boolean => existsSync(quitFile(dir));

/** For when the program that wrote it is gone for good. */
export function removeConnectionFile(dir: string = dataDir()): void {
  rmSync(file(dir), { force: true });
}

/** Removes the file, but only if it is still this process's own. */
export function removeConnection(pid: number, dir: string = dataDir()): void {
  if (readConnection(dir)?.pid === pid) rmSync(file(dir), { force: true });
}
