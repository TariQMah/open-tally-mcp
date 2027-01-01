/** Reading and replacing another program's settings file without losing anything in it. */
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

import type { ConnectEnv } from "./env.ts";

export const BACKUP_MARK = ".otm-backup-";
const BACKUPS_KEPT = 3;
/** Claude Code keeps history in its file, which grows large. */
const MAX_BYTES = 64 * 1024 * 1024;
const BOM = "\uFEFF";

export class ConnectError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400,
  ) {
    super(message);
    this.name = "ConnectError";
  }
}

export interface Doc {
  path: string;
  /** `null` when there is no file. */
  bytes: Buffer | null;
  /** Without the byte order mark. */
  text: string;
  bom: boolean;
}

function readBytes(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (failure) {
    if (failure instanceof Error && "code" in failure && failure.code === "ENOENT") {
      // Writing here would put an ordinary file in the place of the link.
      if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new ConnectError(
          "The settings file is a link to a file that is not there, so it was left as it is. " +
            `Restore that file or remove the link, then try again: ${path}`,
        );
      }
      return null;
    }
    throw new ConnectError(`The settings file could not be opened: ${path}`);
  }
}

export function readDoc(path: string): Doc {
  const bytes = readBytes(path);
  if (bytes === null) return { path, bytes, text: "", bom: false };
  if (bytes.length > MAX_BYTES) {
    const size = Math.ceil(bytes.length / 1024 / 1024);
    throw new ConnectError(
      `The settings file is too large to change safely (${size} MB), so it was left as it is: ${path}`,
    );
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (text.includes("\u0000")) throw new Error();
  } catch {
    throw new ConnectError(
      `The settings file is not ordinary text, so it was left as it is: ${path}`,
    );
  }
  const bom = text.startsWith(BOM);
  return { path, bytes, text: bom ? text.slice(1) : text, bom };
}

const same = (a: Buffer | null, b: Buffer | null): boolean =>
  a === null || b === null ? a === b : a.equals(b);

function writeNew(path: string, content: string | Buffer): void {
  const file = openSync(path, "wx", 0o600);
  try {
    writeFileSync(file, content);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

/**
 * Puts `from` in the place of `to`, as long as `to` still holds `expected`; `false` when it does
 * not. Antivirus and indexers hold new files open for a moment on Windows, so this tries again,
 * and looks again each time: the app may save its settings while we wait.
 */
async function replace(
  env: ConnectEnv,
  from: string,
  to: string,
  expected: Buffer | null,
): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    if (!same(readBytes(to), expected)) return false;
    try {
      env.rename(from, to);
      return true;
    } catch (failure) {
      if (attempt >= 5) throw failure;
      await Bun.sleep(100 * attempt);
    }
  }
}

function prune(path: string): void {
  const prefix = `${basename(path)}${BACKUP_MARK}`;
  const old = readdirSync(dirname(path))
    .filter((name) => name.startsWith(prefix))
    .toSorted()
    .slice(0, -BACKUPS_KEPT);
  for (const name of old) rmSync(join(dirname(path), name), { force: true });
}

/**
 * A dated copy beside the file, with the same access rights: settings files of AI apps often hold
 * other programs' passwords. `null` when there is no file to copy.
 */
export async function backUp(env: ConnectEnv, doc: Doc): Promise<string | null> {
  if (doc.bytes === null) return null;
  const stamp = env.now().toISOString().replaceAll(/[-:.]/g, "");
  let backup = `${doc.path}${BACKUP_MARK}${stamp}`;
  for (let n = 1; existsSync(backup); n++) backup = `${doc.path}${BACKUP_MARK}${stamp}-${n}`;
  try {
    // Empty first: the content only goes in once the rights are right.
    writeNew(backup, "");
    await env.copyRights(doc.path, backup);
    writeFileSync(backup, doc.bytes);
  } catch {
    rmSync(backup, { force: true });
    throw new ConnectError(`A backup could not be made, so nothing was changed: ${doc.path}`);
  }
  prune(doc.path);
  return backup;
}

export function isReadOnly(path: string): boolean {
  return existsSync(path) && (statSync(path).mode & 0o222) === 0;
}

export type Written =
  { changedMeanwhile: true } | { changedMeanwhile: false; backup: string | null };

/**
 * Replaces the file in one step, after a backup. Writes nothing when the file is no longer what
 * `doc` holds; the caller then reads it again.
 */
export async function writeDoc(env: ConnectEnv, doc: Doc, text: string): Promise<Written> {
  // Through a link, so that a settings file kept elsewhere stays linked.
  const path = doc.bytes === null ? doc.path : realpathSync(doc.path);
  if (isReadOnly(path)) {
    throw new ConnectError(
      `The settings file is marked read-only, so it was left as it is: ${doc.path}`,
    );
  }
  mkdirSync(dirname(path), { recursive: true });
  const content = Buffer.from((doc.bom ? BOM : "") + text, "utf8");
  const temp = `${path}.otm-tmp-${process.pid}-${crypto.randomUUID()}`;
  let backup: string | null;
  try {
    backup = await backUp(env, { ...doc, path });
    writeNew(temp, "");
    if (doc.bytes !== null) await env.copyRights(path, temp);
    writeFileSync(temp, content, { flush: true });
    if (!(await replace(env, temp, path, doc.bytes))) {
      if (backup) rmSync(backup, { force: true });
      return { changedMeanwhile: true };
    }
  } catch (failure) {
    if (failure instanceof ConnectError) throw failure;
    throw new ConnectError(
      `The settings file could not be saved, so it was left as it is: ${doc.path}`,
    );
  } finally {
    rmSync(temp, { force: true });
  }
  if (!same(readBytes(path), content)) {
    throw new ConnectError(`The settings file did not keep the change: ${doc.path}`);
  }
  return { changedMeanwhile: false, backup };
}
