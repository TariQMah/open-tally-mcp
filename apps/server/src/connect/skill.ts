/**
 * The guidance skill in an AI app's skills folder. A note beside the files records what we wrote, so
 * that a copy the user has changed is never overwritten or removed.
 */
import { mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

export type SkillFiles = Readonly<Record<string, string>>;

/** Hidden, so that AI apps do not read it as part of the skill. */
export const RECORD = ".open-tally-mcp.json";

const RecordSchema = z.object({
  // Plain names only: this is read from disk and decides which files are removed.
  files: z.record(z.string().regex(/^[\w-]+\.md$/), z.string()),
});
type Hashes = Record<string, string>;

const hash = (content: string | Buffer): string =>
  new Bun.CryptoHasher("sha256").update(content).digest("hex");

/** `null` when there is no such file. */
function read(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (failure) {
    if (failure instanceof Error && "code" in failure && failure.code === "ENOENT") return null;
    throw failure;
  }
}

/** What we recorded, `null` without a record, `"unreadable"` when it is not one of ours. */
function record(dir: string): Hashes | null | "unreadable" {
  const bytes = read(join(dir, RECORD));
  if (bytes === null) return null;
  try {
    return RecordSchema.parse(JSON.parse(bytes.toString("utf8"))).files;
  } catch {
    return "unreadable";
  }
}

/** Every file we wrote is still there, and no file of ours holds anything we did not write. */
function untouched(dir: string, recorded: Hashes, files: SkillFiles): boolean {
  return [...new Set([...Object.keys(recorded), ...Object.keys(files)])].every((name) => {
    const found = read(join(dir, name));
    if (found === null) return !Object.hasOwn(recorded, name);
    const now = hash(found);
    return now === recorded[name] || (Object.hasOwn(files, name) && now === hash(files[name]!));
  });
}

function save(dir: string, name: string, content: string): void {
  const temp = join(dir, `.${name}.tmp`);
  writeFileSync(temp, content);
  renameSync(temp, join(dir, name));
}

function write(dir: string, recorded: Hashes, files: SkillFiles): void {
  mkdirSync(dir, { recursive: true });
  const hashes: Hashes = {};
  for (const [name, content] of Object.entries(files)) {
    hashes[name] = hash(content);
    if (recorded[name] !== hashes[name] || read(join(dir, name)) === null) save(dir, name, content);
  }
  // Files an older version had.
  for (const name of Object.keys(recorded)) {
    if (!Object.hasOwn(files, name)) rmSync(join(dir, name), { force: true });
  }
  save(dir, RECORD, `${JSON.stringify({ files: hashes }, null, 2)}\n`);
}

/** `kept`: the user's own or changed copy is there, and was left as it is. */
export function installSkill(dir: string, files: SkillFiles): "installed" | "kept" {
  const recorded = record(dir);
  if (recorded === "unreadable" || !untouched(dir, recorded ?? {}, files)) return "kept";
  write(dir, recorded ?? {}, files);
  return "installed";
}

/** Brings a copy we installed earlier up to this version. Never adds one. */
export function refreshSkill(dir: string, files: SkillFiles): void {
  const recorded = record(dir);
  if (recorded === null || recorded === "unreadable" || !untouched(dir, recorded, files)) return;
  const current =
    Object.keys(recorded).length === Object.keys(files).length &&
    Object.entries(files).every(([name, content]) => recorded[name] === hash(content));
  if (!current) write(dir, recorded, files);
}

/** `none`: we did not install one here. */
export function removeSkill(dir: string): "removed" | "kept" | "none" {
  const recorded = record(dir);
  if (recorded === null) return "none";
  if (recorded === "unreadable" || !untouched(dir, recorded, {})) return "kept";
  for (const name of [...Object.keys(recorded), RECORD]) rmSync(join(dir, name), { force: true });
  try {
    rmdirSync(dir);
  } catch {
    // The user has put other files in it.
  }
  return "removed";
}
