/**
 * Everything Connect takes from the PC. Passed in, so that tests work in folders of their own and
 * can never reach the real settings of an AI app.
 */
import { chmodSync, existsSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { bridgeCommand } from "../update/locations.ts";

export interface Command {
  command: string;
  args: string[];
}

/** A running program that is spoken to through its input and output. */
export interface Child {
  write(text: string): void;
  /** Closes the input. */
  close(): void;
  output: ReadableStream<Uint8Array>;
  exited: Promise<unknown>;
  kill(): void;
}

export interface ConnectEnv {
  platform: NodeJS.Platform;
  home: string;
  vars: Readonly<Record<string, string | undefined>>;
  /** What AI apps must start. */
  command(): Command;
  /** Runs a program to its end. Resolves to its exit code. */
  run(command: string[], vars: Record<string, string | undefined>): Promise<number>;
  /** Starts a program to talk to. Throws when it cannot be started. */
  start(command: string[], vars: Record<string, string | undefined>): Child;
  /** Moves a file over another in one step. */
  rename(from: string, to: string): void;
  /** Gives a new file the access rights of an existing one. Throws when it cannot. */
  copyRights(from: string, to: string): Promise<void>;
  now(): Date;
}

async function run(command: string[], vars: Record<string, string | undefined>): Promise<number> {
  const child = Bun.spawn(command, {
    env: vars,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    windowsHide: true,
    timeout: 30_000,
  });
  return child.exited;
}

export function start(command: string[], vars: Record<string, string | undefined>): Child {
  const child = Bun.spawn(command, {
    env: vars,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
  });
  return {
    write: (text) => {
      void child.stdin.write(text);
      void child.stdin.flush();
    },
    close: () => void child.stdin.end(),
    output: child.stdout,
    exited: child.exited,
    kill: () => child.kill(),
  };
}

/** Only the access list. The paths go in variables, so no file name is ever read as script. */
const COPY_ACL = [
  "$ErrorActionPreference='Stop'",
  "$from=[IO.File]::GetAccessControl($env:OTM_FROM,'Access')",
  "$to=New-Object System.Security.AccessControl.FileSecurity",
  "$to.SetSecurityDescriptorSddlForm($from.GetSecurityDescriptorSddlForm('Access'),'Access')",
  "[IO.File]::SetAccessControl($env:OTM_TO,$to)",
].join(";");

export async function copyRights(from: string, to: string): Promise<void> {
  if (process.platform !== "win32") {
    chmodSync(to, statSync(from).mode & 0o777);
    return;
  }
  const root = process.env.SystemRoot ?? "C:\\Windows";
  const shell = join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  // A PowerShell 7 module path, inherited from the shell, stops Windows PowerShell loading its own.
  const vars: Record<string, string | undefined> = { ...process.env, OTM_FROM: from, OTM_TO: to };
  delete vars.PSModulePath;
  const code = await run([shell, "-NoProfile", "-NonInteractive", "-Command", COPY_ACL], vars);
  if (code !== 0) throw new Error("The access rights could not be copied.");
}

export function systemEnv(): ConnectEnv {
  return {
    platform: process.platform,
    home: homedir(),
    vars: process.env,
    command: bridgeCommand,
    run,
    start,
    rename: renameSync,
    copyRights,
    now: () => new Date(),
  };
}

export const appData = (env: ConnectEnv): string =>
  env.vars.APPDATA ?? join(env.home, "AppData", "Roaming");
export const localAppData = (env: ConnectEnv): string =>
  env.vars.LOCALAPPDATA ?? join(env.home, "AppData", "Local");

/** The first of these files that exists, or `null`. */
export const firstFile = (paths: string[]): string | null =>
  paths.find((p) => existsSync(p)) ?? null;

/** Where a command-line program is usually installed on Windows, and on the PATH. */
export function findProgram(env: ConnectEnv, name: string): string | null {
  const windows = env.platform === "win32";
  const folders = [
    join(env.home, ".local", "bin"),
    join(env.home, ".bun", "bin"),
    join(appData(env), "npm"),
    ...(env.vars.PATH ?? env.vars.Path ?? "").split(windows ? ";" : ":"),
  ];
  const names = windows ? [`${name}.exe`, `${name}.cmd`] : [name];
  return firstFile(folders.filter(Boolean).flatMap((dir) => names.map((n) => join(dir, n))));
}
