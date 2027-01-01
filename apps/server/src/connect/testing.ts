/** A pretend Windows user folder for tests. Nothing outside it is read or written. */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { ConnectEnv } from "./env.ts";
import { BACKUP_MARK } from "./files.ts";

export const PROGRAM =
  "C:\\Users\\Zoë Kumar\\AppData\\Local\\OpenTallyMCP\\bin\\open-tally-mcp.exe";

export interface Pc {
  env: ConnectEnv;
  home: string;
  /** Command lines given to `env.run`. */
  ran: string[][];
  /** What `env.run` does. */
  onRun: (command: string[]) => number;
  path(relative: string): string;
  write(relative: string, content: string): string;
  read(relative: string): string;
  backups(relative: string): string[];
  remove(): void;
}

export function pc(vars: Record<string, string> = {}): Pc {
  // A space and letters outside ASCII, as in many user names.
  const root = mkdtempSync(join(tmpdir(), "otm connect "));
  const home = join(root, "Zoë Kumar");
  mkdirSync(home);
  let time = Date.UTC(2027, 0, 1);
  const self: Pc = {
    home,
    ran: [],
    onRun: () => 1,
    env: {
      platform: "win32",
      home,
      vars: {
        APPDATA: join(home, "AppData", "Roaming"),
        LOCALAPPDATA: join(home, "AppData", "Local"),
        ...vars,
      },
      command: () => ({ command: PROGRAM, args: ["mcp"] }),
      run: async (command) => {
        self.ran.push(command);
        return self.onRun(command);
      },
      // Nothing is started unless a test says what.
      start: () => {
        throw new Error("No program to start in this test.");
      },
      rename: renameSync,
      copyRights: async () => {},
      now: () => new Date((time += 1000)),
    },
    path: (relative) => join(home, relative),
    write: (relative, content) => {
      const file = join(home, relative);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    },
    read: (relative) => readFileSync(join(home, relative), "utf8"),
    backups: (relative) => {
      const file = join(home, relative);
      if (!existsSync(dirname(file))) return [];
      return readdirSync(dirname(file))
        .filter((name) => name.includes(BACKUP_MARK))
        .toSorted()
        .map((name) => join(dirname(file), name));
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
  return self;
}
