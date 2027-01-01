/**
 * How another process of this app (the `mcp` bridge) finds the running background process. The file
 * lives in the user's own data folder and is rewritten at every start.
 *
 * The file can be left behind when the app ends suddenly, and another program could then be
 * listening on the port. So the listener first has to show that it knows `proofKey`, and only then
 * is anything sent to it or believed. AI apps may still run the copy of the bridge from before an
 * update, so the question and the answer must stay as they are; a change needs a new label.
 */
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { sameSecret } from "./auth.ts";
import { dataDir } from "./paths.ts";

const ConnectionSchema = z.object({
  port: z.int().min(1).max(65535),
  pid: z.int().positive(),
  version: z.string(),
  /** Send as `Authorization: Bearer <mcpToken>` to `http://127.0.0.1:<port>/mcp`. */
  mcpToken: z.string().min(32),
  /** Lets a second start ask the running copy for a sign-in link. Not a web page session. */
  controlToken: z.string().min(32),
  /** Checks that the listener is this app. Never sent anywhere. */
  proofKey: z.string().min(32),
});
export type Connection = z.infer<typeof ConnectionSchema>;

export const PROOF_PATH = "/api/prove";
const PROOF_LABEL = "open-tally-mcp listener proof v1";
/** 32 bytes in base64url: both the nonce and the answer. */
export const NonceSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const ProofSchema = z.object({ proof: NonceSchema });

/** The port is the one listened on, so that an answer fetched from elsewhere does not fit. */
export const proofOf = (key: string, port: number, nonce: string): string =>
  createHmac("sha256", key).update(`${PROOF_LABEL}\n${port}\n${nonce}`).digest("base64url");

/** `nobody` also covers an app that is still starting. */
export type Listener = "ours" | "stranger" | "nobody";

export async function proveListener(
  { port, proofKey }: Pick<Connection, "port" | "proofKey">,
  timeoutMs = 2000,
): Promise<Listener> {
  const nonce = randomBytes(32).toString("base64url");
  let status: number;
  let body: string;
  try {
    const response = await fetch(`http://127.0.0.1:${port}${PROOF_PATH}?nonce=${nonce}`, {
      signal: AbortSignal.timeout(timeoutMs),
      keepalive: false,
      redirect: "manual",
    });
    status = response.status;
    body = await response.text();
  } catch {
    return "nobody";
  }
  if (status === 503) return "nobody";
  try {
    const { proof } = ProofSchema.parse(JSON.parse(body));
    if (status === 200 && sameSecret(proof, proofOf(proofKey, port, nonce))) return "ours";
  } catch {
    // Not an answer of ours.
  }
  return "stranger";
}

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
