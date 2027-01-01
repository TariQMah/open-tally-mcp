/**
 * Runs the check in a short-lived process of this same program and reads its answer from that
 * process's own output, so that nothing sent over the port can stand in for it. A fault in the
 * Windows calls ends that process only.
 */
import { join } from "node:path";

import { AnswerSchema, type Answer } from "./answer.ts";

export const COMMAND = "confirm-windows";
/** A box still open after this is closed, by ending the process that shows it. */
export const LIMIT_MS = 2 * 60 * 1000;

/** Asks the person at the PC. Stopped early when `signal` aborts. */
export type Confirm = (signal?: AbortSignal) => Promise<Answer>;

function ownCommand(): string[] {
  return Bun.isStandaloneExecutable
    ? [process.execPath, COMMAND]
    : [process.execPath, join(import.meta.dir, "../main.ts"), COMMAND];
}

export async function askInChild(
  command: string[],
  signal?: AbortSignal,
  limitMs = LIMIT_MS,
): Promise<Answer> {
  if (signal?.aborted) return "cancelled";
  let late = false;
  try {
    const child = Bun.spawn(command, { stdin: "ignore", stdout: "pipe", stderr: "ignore" });
    const end = (): void => child.kill();
    const timer = setTimeout(() => {
      late = true;
      end();
    }, limitMs);
    signal?.addEventListener("abort", end);
    try {
      const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      if (late) return "timed_out";
      if (signal?.aborted) return "cancelled";
      // An answer counts only from a process that also ended well.
      return code === 0 ? AnswerSchema.parse(JSON.parse(output)).answer : "failed";
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", end);
    }
  } catch {
    return late ? "timed_out" : "failed";
  }
}

export const confirmWithWindows: Confirm = async (signal) =>
  process.platform === "win32" ? askInChild(ownCommand(), signal) : "not_possible";
