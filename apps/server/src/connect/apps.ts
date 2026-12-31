/** What we know about each AI app. Sources and dates are in `docs/connect-notes.md`. */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  appData,
  findProgram,
  firstFile,
  localAppData,
  type Command,
  type ConnectEnv,
} from "./env.ts";

/** Our name in every app's settings. */
export const SERVER_NAME = "open-tally";

export interface FileView {
  file: string;
  exists: boolean;
  value: Record<string, unknown>;
}

export interface AutoApp {
  id: string;
  name: string;
  /** The app reads plain JSON only: no comments, no extra commas. */
  strict: boolean;
  restart: string;
  installed(env: ConnectEnv): boolean;
  /** Settings files that can hold our entry, the one the app prefers first. */
  files(env: ConnectEnv): string[];
  /** Where our entry can be inside a file. */
  paths: readonly (readonly string[])[];
  /** Where to add the entry when no file has it. */
  place(files: FileView[]): { file: string; path: readonly string[] };
  create(start: Command, path: readonly string[]): Record<string, unknown>;
  /** The settings that say what to start, in this app's shape. */
  startFields(start: Command): Record<string, unknown>;
  /** What an entry starts, or `null` when it does not start a program. */
  read(entry: Record<string, unknown>): Command | null;
  /** The app's own command, where using it is safer than editing its file. */
  cli?(env: ConnectEnv): string | null;
  skillDir?(env: ConnectEnv): string;
  steps: string[];
  snippet(start: Command): string;
}

export interface ManualApp {
  id: string;
  name: string;
  installed(env: ConnectEnv): boolean;
  steps: string[];
  snippet(start: Command): string;
}

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The usual `command` and `args` pair. */
function readPair(entry: Record<string, unknown>): Command | null {
  const { command, args = [] } = entry;
  return typeof command === "string" && strings(args) ? { command, args } : null;
}

const json = (value: unknown): string => JSON.stringify(value, null, 2);
const block = (group: string, entry: unknown): string =>
  json({ [group]: { [SERVER_NAME]: entry } });
const pair = (start: Command) => ({ command: start.command, args: start.args });

function singleFile(file: (env: ConnectEnv) => string) {
  return {
    files: (env: ConnectEnv) => [file(env)],
    paths: [["mcpServers", SERVER_NAME]],
    place: ([view]: FileView[]) => ({ file: view!.file, path: ["mcpServers", SERVER_NAME] }),
    startFields: pair,
    read: readPair,
  };
}

const exists = (...parts: string[]): boolean => existsSync(join(...parts));

/** The folder of a Microsoft Store (MSIX) install of Claude Desktop, if there is one. */
function claudeStoreDir(env: ConnectEnv): string | null {
  const packages = join(localAppData(env), "Packages");
  if (!existsSync(packages)) return null;
  const found = readdirSync(packages).find((n) => /^(Anthropic\.)?Claude_[a-z0-9]+$/i.test(n));
  return found ? join(packages, found) : null;
}

/**
 * A Store install reads its own private copy of the file when it has one, and the ordinary file
 * otherwise.
 */
function claudeDesktopFile(env: ConnectEnv): string {
  const name = "claude_desktop_config.json";
  const real = join(appData(env), "Claude", name);
  const store = claudeStoreDir(env);
  if (!store) return real;
  const folder = join(store, "LocalCache", "Roaming", "Claude");
  const found = firstFile([join(folder, name), real]);
  return found ?? (existsSync(folder) ? join(folder, name) : real);
}

const claudeDesktop: AutoApp = {
  id: "claude-desktop",
  name: "Claude Desktop",
  strict: true,
  restart:
    "Close Claude Desktop completely (right-click its icon near the clock and choose Quit), then open it again.",
  installed: (env) =>
    exists(appData(env), "Claude") ||
    exists(localAppData(env), "AnthropicClaude") ||
    claudeStoreDir(env) !== null,
  ...singleFile(claudeDesktopFile),
  create: pair,
  steps: [
    "In Claude Desktop, open Settings, then Developer, then Edit Config.",
    "Add the text below to the file. If it already has a part called mcpServers, add only the open-tally lines inside it.",
    "Save the file, quit Claude Desktop completely and open it again.",
  ],
  snippet: (start) => block("mcpServers", pair(start)),
};

const claudeConfigDir = (env: ConnectEnv): string =>
  env.vars.CLAUDE_CONFIG_DIR || join(env.home, ".claude");

const claudeExe = (env: ConnectEnv): string | null =>
  firstFile([join(env.home, ".local", "bin", env.platform === "win32" ? "claude.exe" : "claude")]);

const claudeCodeFile = (env: ConnectEnv): string =>
  join(env.vars.CLAUDE_CONFIG_DIR || env.home, ".claude.json");

const claudeCode: AutoApp = {
  id: "claude-code",
  name: "Claude Code",
  strict: true,
  restart: "Close Claude Code and start it again.",
  installed: (env) => existsSync(claudeCodeFile(env)) || findProgram(env, "claude") !== null,
  ...singleFile(claudeCodeFile),
  create: (start) => ({ type: "stdio", ...pair(start) }),
  // Claude Code rewrites this file while it runs, so its own command is safer than editing it.
  cli: claudeExe,
  skillDir: (env) => join(claudeConfigDir(env), "skills", SERVER_NAME),
  steps: [
    "Open the file .claude.json in your user folder.",
    "Add the text below. If it already has a part called mcpServers, add only the open-tally lines inside it.",
    "Save the file, then close Claude Code and start it again.",
  ],
  snippet: (start) => block("mcpServers", { type: "stdio", ...pair(start) }),
};

const openCodeDir = (env: ConnectEnv): string =>
  join(env.vars.XDG_CONFIG_HOME || join(env.home, ".config"), "opencode");

/** OpenCode 2 keeps servers under `mcp.servers`; OpenCode 1 under `mcp`, which 2 also reads. */
const OPENCODE_NEW = ["mcp", "servers", SERVER_NAME] as const;
const OPENCODE_OLD = ["mcp", SERVER_NAME] as const;

const openCode: AutoApp = {
  id: "opencode",
  name: "OpenCode",
  strict: false,
  restart: "Close OpenCode and start it again.",
  installed: (env) => existsSync(openCodeDir(env)) || findProgram(env, "opencode") !== null,
  files: (env) => ["opencode.jsonc", "opencode.json"].map((n) => join(openCodeDir(env), n)),
  paths: [OPENCODE_NEW, OPENCODE_OLD],
  place(files) {
    const mcp = (view: FileView) => (isObject(view.value.mcp) ? view.value.mcp : null);
    const usesNew = files.some((view) => {
      const servers = mcp(view)?.servers;
      // `type` would make it a version 1 server that happens to be called "servers".
      return isObject(servers) && !("type" in servers);
    });
    const view = files.find(mcp) ?? files.find((v) => v.exists) ?? files.at(-1)!;
    return { file: view.file, path: usesNew ? OPENCODE_NEW : OPENCODE_OLD };
  },
  create: (start, path) => ({
    type: "local",
    command: [start.command, ...start.args],
    // Version 2 hides tools behind a script by default. Version 1 waits only 5 seconds by default.
    ...(path.length === OPENCODE_NEW.length ? { codemode: false } : { timeout: 300_000 }),
  }),
  startFields: (start) => ({ command: [start.command, ...start.args] }),
  read(entry) {
    if (!strings(entry.command) || entry.command.length === 0) return null;
    const [command, ...args] = entry.command;
    return { command: command!, args };
  },
  skillDir: (env) => join(openCodeDir(env), "skills", SERVER_NAME),
  steps: [
    "Open the file opencode.json in the folder .config\\opencode in your user folder.",
    "Add the text below. If it already has a part called mcp, add only the open-tally lines inside it.",
    "Save the file, then close OpenCode and start it again.",
  ],
  snippet: (start) =>
    block("mcp", { type: "local", command: [start.command, ...start.args], timeout: 300_000 }),
};

function piDir(env: ConnectEnv): string {
  const set = env.vars.PI_CODING_AGENT_DIR?.trim();
  if (!set) return join(env.home, ".pi", "agent");
  return set === "~" || set.startsWith("~/") || set.startsWith("~\\")
    ? join(env.home, set.slice(2))
    : set;
}

const piEntry = (start: Command) => ({
  ...pair(start),
  // Seconds. `direct` shows the tools to the model instead of hiding them behind a script.
  timeout: 300,
  exposure: "direct",
});

const pi: AutoApp = {
  id: "pi",
  name: "Pi",
  strict: true,
  restart: "In Pi, type /reload, or close Pi and start it again.",
  installed: (env) => existsSync(piDir(env)) || findProgram(env, "pi") !== null,
  ...singleFile((env) => join(piDir(env), "mcp.json")),
  create: piEntry,
  skillDir: (env) => join(piDir(env), "skills", SERVER_NAME),
  steps: [
    "Update Pi to version 0.99 or newer. The pi-mcp-adapter extension is optional and reads the same file.",
    "Open the file mcp.json in the folder .pi\\agent in your user folder, or create it.",
    "Add the text below, save, then type /reload in Pi.",
  ],
  snippet: (start) => block("mcpServers", piEntry(start)),
};

export const AUTO_APPS: readonly AutoApp[] = [claudeDesktop, claudeCode, openCode, pi];

const inHome =
  (...parts: string[]) =>
  (env: ConnectEnv): boolean =>
    exists(env.home, ...parts);

const mcpServers = (start: Command): string => block("mcpServers", pair(start));

export const MANUAL_APPS: readonly ManualApp[] = [
  {
    id: "cursor",
    name: "Cursor",
    installed: inHome(".cursor"),
    steps: [
      "Open the file mcp.json in the folder .cursor in your user folder, or create it.",
      "Add the text below, save, then restart Cursor.",
    ],
    snippet: mcpServers,
  },
  {
    id: "vscode",
    name: "VS Code",
    installed: (env) => exists(appData(env), "Code", "User"),
    steps: [
      "In VS Code, press Ctrl+Shift+P and run: MCP: Open User Configuration.",
      "Add the text below, save, then start the server from the same file.",
    ],
    snippet: (start) => block("servers", { type: "stdio", ...pair(start) }),
  },
  {
    id: "codex",
    name: "Codex and ChatGPT desktop",
    installed: inHome(".codex"),
    steps: [
      "Open the file config.toml in the folder .codex in your user folder, or create it.",
      "Add the text below at the end, save, then restart the app.",
    ],
    // A JSON string is also a valid TOML string.
    snippet: (start) =>
      [
        `[mcp_servers.${SERVER_NAME}]`,
        `command = ${JSON.stringify(start.command)}`,
        `args = [${start.args.map((a) => JSON.stringify(a)).join(", ")}]`,
        "tool_timeout_sec = 300",
      ].join("\n"),
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    installed: inHome(".gemini", "settings.json"),
    steps: [
      "Open the file settings.json in the folder .gemini in your user folder, or create it.",
      "Add the text below, save, then restart Gemini CLI.",
    ],
    snippet: mcpServers,
  },
  {
    id: "lm-studio",
    name: "LM Studio",
    installed: inHome(".lmstudio"),
    steps: [
      "In LM Studio, open the Program tab on the right, choose Install, then Edit mcp.json.",
      "Add the text below and save.",
    ],
    snippet: mcpServers,
  },
  {
    id: "cline",
    name: "Cline",
    installed: (env) =>
      exists(env.home, ".cline") ||
      exists(appData(env), "Code", "User", "globalStorage", "saoudrizwan.claude-dev"),
    steps: [
      "In Cline, click the MCP Servers icon, open Configure, then click Configure MCP Servers.",
      "Add the text below and save.",
    ],
    snippet: mcpServers,
  },
];
