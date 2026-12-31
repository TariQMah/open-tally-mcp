/**
 * The copies made before an upgrade hold business data too, so they do not outlive the user's
 * wish to delete it.
 */
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

export const BACKUP_DAYS = 30;

/** Oldest first. */
export function backupFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => /^backup-.*\.sqlite$/.test(name))
    .toSorted()
    .map((name) => join(dir, name));
}

/** Removes these files. Returns those that could not be removed. */
export function removeFiles(paths: readonly string[]): string[] {
  return paths.filter((path) => {
    try {
      rmSync(path, { force: true });
      return false;
    } catch {
      return true;
    }
  });
}

export function removeOldBackups(dir: string, now = Date.now()): string[] {
  const cutoff = now - BACKUP_DAYS * 24 * 60 * 60 * 1000;
  return removeFiles(
    backupFiles(dir).filter(
      (path) => (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? now) < cutoff,
    ),
  );
}
