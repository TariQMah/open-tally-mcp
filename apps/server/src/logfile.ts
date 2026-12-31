/** A small local log of what the program did. Never write names, amounts or entry text to it. */
import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_BYTES = 500_000;

export function logFile(dir: string): (message: string) => void {
  const path = join(dir, "app.log");
  return (message) => {
    try {
      mkdirSync(dir, { recursive: true });
      if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) {
        renameSync(path, `${path}.1`);
      }
      appendFileSync(path, `${new Date().toISOString()} ${message}\n`);
    } catch {
      // A log that cannot be written must not stop the program.
    }
  };
}
