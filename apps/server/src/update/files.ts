/** The updater's own small files, in the data folder, so that they survive updates. */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

export const updateDir = (data: string): string => join(data, "update");

const PreferencesSchema = z.object({
  autoUpdate: z.boolean().default(true),
  startAtLogin: z.boolean().default(true),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

const StateSchema = z.object({
  /** The version being installed when the program last stopped. */
  installing: z.string().optional(),
  /** A version that did not install. Not tried again by itself. */
  failed: z.string().optional(),
});
export type State = z.infer<typeof StateSchema>;

const InstallingSchema = z.object({ pid: z.int().positive(), at: z.number() });
/** Longer than any install takes. */
const INSTALLING_MS = 5 * 60 * 1000;

function read(data: string, name: string): unknown {
  try {
    return JSON.parse(readFileSync(join(updateDir(data), name), "utf8"));
  } catch {
    return {};
  }
}

function write(data: string, name: string, value: unknown): void {
  mkdirSync(updateDir(data), { recursive: true });
  const file = join(updateDir(data), name);
  writeFileSync(`${file}.tmp`, JSON.stringify(value));
  renameSync(`${file}.tmp`, file);
}

export function readPreferences(data: string): Preferences {
  const parsed = PreferencesSchema.safeParse(read(data, "preferences.json"));
  return parsed.success ? parsed.data : PreferencesSchema.parse({});
}
export const writePreferences = (data: string, value: Preferences): void =>
  write(data, "preferences.json", value);

export function readState(data: string): State {
  const parsed = StateSchema.safeParse(read(data, "state.json"));
  return parsed.success ? parsed.data : {};
}
export const writeState = (data: string, value: State): void => write(data, "state.json", value);

/** While Velopack's updater replaces the program, the bridge must wait and not start the old one. */
export const markInstalling = (data: string, pid: number): void =>
  write(data, "installing.json", { pid, at: Date.now() });

export const clearInstalling = (data: string): void =>
  rmSync(join(updateDir(data), "installing.json"), { force: true });

export function isInstalling(data: string): boolean {
  const parsed = InstallingSchema.safeParse(read(data, "installing.json"));
  if (!parsed.success || Date.now() - parsed.data.at > INSTALLING_MS) return false;
  try {
    process.kill(parsed.data.pid, 0);
    return true;
  } catch {
    return false;
  }
}
