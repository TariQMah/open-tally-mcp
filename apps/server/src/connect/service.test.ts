import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";

import { ConnectClientSchema } from "@otm/shared";

import { parseJsonc } from "./jsonc.ts";
import { Connect } from "./service.ts";
import { pc, PROGRAM, type Pc } from "./testing.ts";

let box: Pc;
let connect: Connect;

beforeEach(() => {
  box = pc();
  connect = new Connect(box.env);
});
afterEach(() => box.remove());

const DESKTOP = "AppData/Roaming/Claude/claude_desktop_config.json";
const CLAUDE = ".claude.json";
const OPENCODE = ".config/opencode/opencode.json";
const PI = ".pi/agent/mcp.json";

const APPS = [
  { id: "claude-desktop", file: DESKTOP, group: ["mcpServers"] },
  { id: "claude-code", file: CLAUDE, group: ["mcpServers"] },
  { id: "opencode", file: OPENCODE, group: ["mcp"] },
  { id: "pi", file: PI, group: ["mcpServers"] },
];

const client = (id: string) => connect.list().find((c) => c.id === id)!;

function at(file: string, ...keys: string[]): unknown {
  let node: unknown = parseJsonc(box.read(file).replace(/^\uFEFF/, "")).value;
  for (const key of keys) node = (node as Record<string, unknown> | undefined)?.[key];
  return node;
}

const theirs = (group: string) =>
  `{\n  "theme": "dark",\n  "${group}": {\n    "other": { "command": "x", "env": { "KEY": "s3cret" } }\n  }\n}\n`;

test.each(APPS)("$id: connects and disconnects, leaving the rest alone", async (app) => {
  const before = theirs(app.group[0]!);
  box.write(app.file, before);
  expect(client(app.id)).toMatchObject({ installed: true, connected: false, canAutoConnect: true });

  const done = await connect.connect(app.id);
  expect(done.client.connected).toBe(true);
  ConnectClientSchema.parse(done.client);
  expect(readFileSync(done.backupPath!, "utf8")).toBe(before);
  const entry = at(app.file, ...app.group, "open-tally");
  expect(JSON.stringify(entry)).toContain(JSON.stringify(PROGRAM));
  expect(box.read(app.file)).toContain('"other": { "command": "x", "env": { "KEY": "s3cret" } }');

  const after = box.read(app.file);
  const again = await connect.connect(app.id);
  expect(again.message).toContain("already connected");
  expect(again.backupPath).toBeNull();
  expect(box.read(app.file)).toBe(after);

  const gone = await connect.disconnect(app.id);
  expect(gone.client.connected).toBe(false);
  expect(box.read(app.file)).toBe(before);
});

test.each(APPS)(
  "$id: creates a missing file and folder, and keeps an empty one valid",
  async (app) => {
    mkdirSync(box.path(app.file.slice(0, app.file.lastIndexOf("/"))), { recursive: true });
    if (app.id === "claude-code") box.write(".local/bin/claude.exe", "");
    const done = await connect.connect(app.id);
    expect(done.client.connected).toBe(true);
    expect(done.backupPath).toBeNull();
    writeFileSync(box.path(app.file), "  \n");
    expect((await connect.connect(app.id)).client.connected).toBe(true);
  },
);

test("an app that is not there gets no settings file", async () => {
  for (const app of APPS) {
    expect(client(app.id)).toMatchObject({
      installed: false,
      connected: false,
      canAutoConnect: false,
    });
    await expect(connect.connect(app.id)).rejects.toThrow("was not found");
    expect(existsSync(box.path(app.file))).toBe(false);
  }
});

test("disconnecting when never connected changes nothing", async () => {
  box.write(DESKTOP, theirs("mcpServers"));
  const done = await connect.disconnect("claude-desktop");
  expect(done.message).toContain("was not connected");
  expect(box.read(DESKTOP)).toBe(theirs("mcpServers"));
  expect(box.backups(DESKTOP)).toEqual([]);
});

test.each([
  ["a mistake", '{ "mcpServers": { '],
  ["a comment, which the app cannot read", '{\n  // hello\n  "mcpServers": {}\n}\n'],
  ["a trailing comma, which the app cannot read", '{ "mcpServers": {}, }'],
  ["a list", "[]"],
  ["a list where the servers should be", '{ "mcpServers": [] }'],
])("refuses a file with %s", async (_, content) => {
  box.write(DESKTOP, content);
  expect(client("claude-desktop").problem).toContain("left it as it is");
  await expect(connect.connect("claude-desktop")).rejects.toThrow("left it as it is");
  await expect(connect.disconnect("claude-desktop")).rejects.toThrow("left it as it is");
  expect(box.read(DESKTOP)).toBe(content);
  expect(box.backups(DESKTOP)).toEqual([]);
});

test("refuses text in another encoding", async () => {
  mkdirSync(box.path("AppData/Roaming/Claude"), { recursive: true });
  const content = Buffer.from("\uFEFF{}", "utf16le");
  writeFileSync(box.path(DESKTOP), content);
  await expect(connect.connect("claude-desktop")).rejects.toThrow("not ordinary text");
  expect(readFileSync(box.path(DESKTOP))).toEqual(content);
});

test("keeps the byte order mark, Windows line endings and comments", async () => {
  const before =
    '\uFEFF{\r\n  // mine\r\n  "mcp": {\r\n    "other": { "type": "remote", "url": "u" },\r\n  },\r\n}\r\n';
  box.write(".config/opencode/opencode.jsonc", before);
  await connect.connect("opencode");
  const after = box.read(".config/opencode/opencode.jsonc");
  expect(after.startsWith("\uFEFF{\r\n  // mine\r\n")).toBe(true);
  expect(after.replaceAll("\r\n", "")).not.toContain("\n");
  await connect.disconnect("opencode");
  expect(box.read(".config/opencode/opencode.jsonc")).toBe(before);
});

test("leaves a read-only file as it is", async () => {
  const file = box.write(DESKTOP, "{}\n");
  chmodSync(file, 0o444);
  await expect(connect.connect("claude-desktop")).rejects.toThrow("read-only");
  expect(box.read(DESKTOP)).toBe("{}\n");
  expect(box.backups(DESKTOP)).toEqual([]);
});

test("changes nothing when the backup cannot be given the same access rights", async () => {
  box.write(DESKTOP, "{}\n");
  box.env.copyRights = async () => {
    throw new Error("no");
  };
  await expect(connect.connect("claude-desktop")).rejects.toThrow("backup could not be made");
  expect(box.read(DESKTOP)).toBe("{}\n");
  expect(box.backups(DESKTOP)).toEqual([]);
});

test.skipIf(process.platform === "win32")("the file and its backup keep their rights", async () => {
  const file = box.write(DESKTOP, "{}\n");
  chmodSync(file, 0o640);
  const { copyRights } = await import("./env.ts");
  box.env.copyRights = copyRights;
  const done = await connect.connect("claude-desktop");
  expect(statSync(file).mode & 0o777).toBe(0o640);
  expect(statSync(done.backupPath!).mode & 0o777).toBe(0o640);
});

test("starts again when the file changes while we work", async () => {
  const file = box.write(DESKTOP, "{}\n");
  let changes = 0;
  box.env.copyRights = async (_, to) => {
    // The app saves its own change between our read and our write.
    if (to.includes(".otm-tmp-") && changes++ === 0) writeFileSync(file, '{ "new": 1 }\n');
  };
  const done = await connect.connect("claude-desktop");
  expect(at(DESKTOP, "new")).toBe(1);
  expect(done.client.connected).toBe(true);
  expect(readFileSync(done.backupPath!, "utf8")).toBe('{ "new": 1 }\n');
});

test("gives up on a file that never stops changing", async () => {
  const file = box.write(DESKTOP, "{}\n");
  let changes = 0;
  box.env.copyRights = async (_, to) => {
    if (to.includes(".otm-tmp-")) writeFileSync(file, `{ "n": ${++changes} }`);
  };
  await expect(connect.connect("claude-desktop")).rejects.toThrow("keeps changing");
  expect(box.read(DESKTOP)).toBe(`{ "n": ${changes} }`);
});

test("looks again before each try, when the file could not be replaced at once", async () => {
  const file = box.write(DESKTOP, "{}\n");
  const rename = box.env.rename;
  let tries = 0;
  box.env.rename = (from, to) => {
    if (tries++ === 0) {
      // The app saves while its own file is held, and our first try fails.
      writeFileSync(file, '{ "new": 1 }\n');
      throw new Error("EPERM");
    }
    rename(from, to);
  };
  const done = await connect.connect("claude-desktop");
  expect(at(DESKTOP, "new")).toBe(1);
  expect(done.client.connected).toBe(true);
  expect(box.backups(DESKTOP)).toEqual([done.backupPath!]);
  expect(readFileSync(done.backupPath!, "utf8")).toBe('{ "new": 1 }\n');
});

// Making a link needs special rights on Windows.
test.skipIf(process.platform === "win32")(
  "a link to a missing file is not replaced by a file",
  async () => {
    box.write("AppData/Roaming/Claude/other", "");
    symlinkSync(box.path("elsewhere.json"), box.path(DESKTOP));
    await expect(connect.connect("claude-desktop")).rejects.toThrow("link to a file");
    expect(lstatSync(box.path(DESKTOP)).isSymbolicLink()).toBe(true);
    expect(existsSync(box.path("elsewhere.json"))).toBe(false);
    expect(connect.list().find((c) => c.id === "claude-desktop")?.problem).toContain("link");
  },
);

test("a file too large to change says so", async () => {
  box.write(DESKTOP, Buffer.alloc(64 * 1024 * 1024 + 1, " ").toString());
  await expect(connect.connect("claude-desktop")).rejects.toThrow("too large");
});

test("keeps only the last three backups", async () => {
  box.write(DESKTOP, "{}\n");
  for (let i = 0; i < 4; i++) {
    await connect.connect("claude-desktop");
    await connect.disconnect("claude-desktop");
  }
  expect(box.backups(DESKTOP)).toHaveLength(3);
});

test("disconnecting does not bring back an old backup over newer changes", async () => {
  box.write(DESKTOP, "{}\n");
  await connect.connect("claude-desktop");
  const changed = box.read(DESKTOP).replace('"mcpServers"', '"later": true,\n  "mcpServers"');
  box.write(DESKTOP, changed);
  await connect.disconnect("claude-desktop");
  expect(at(DESKTOP, "later")).toBe(true);
  expect(at(DESKTOP, "mcpServers", "open-tally")).toBeUndefined();
});

const OLD = "C:\\Users\\Zoë Kumar\\AppData\\Local\\OpenTallyMCP\\current\\open-tally-mcp.exe";

test("offers to repair an old location, keeping what the user added", async () => {
  const before = `{\n  "mcpServers": {\n    "open-tally": {\n      "command": ${JSON.stringify(OLD)},\n      "args": ["mcp"],\n      "env": { "A": "1" }\n    }\n  }\n}\n`;
  box.write(DESKTOP, before);
  expect(client("claude-desktop")).toMatchObject({ connected: true, needsRepair: true });
  const done = await connect.connect("claude-desktop");
  expect(done.client.needsRepair).toBe(false);
  expect(box.read(DESKTOP)).toBe(before.replace(JSON.stringify(OLD), JSON.stringify(PROGRAM)));
});

test("treats the same path in other letters and slashes as ours", () => {
  const command = PROGRAM.toUpperCase().replaceAll("\\", "/");
  box.write(DESKTOP, JSON.stringify({ mcpServers: { "open-tally": { command, args: ["mcp"] } } }));
  expect(client("claude-desktop")).toMatchObject({ connected: true, needsRepair: false });
});

test.each([
  { command: "node", args: ["mine.js"] },
  { url: "http://example.invalid" },
  { command: PROGRAM, args: ["mcp", "--extra"] },
])("leaves an entry we did not write: %j", async (entry) => {
  const content = JSON.stringify({ mcpServers: { "open-tally": entry } });
  box.write(DESKTOP, content);
  expect(client("claude-desktop").connected).toBe(false);
  expect(client("claude-desktop").problem).toContain("did not write");
  await expect(connect.connect("claude-desktop")).rejects.toThrow("did not write");
  expect((await connect.disconnect("claude-desktop")).message).toContain("left as it is");
  expect(box.read(DESKTOP)).toBe(content);
});

test("switches a switched-off entry on again", async () => {
  box.write(
    OPENCODE,
    JSON.stringify(
      { mcp: { "open-tally": { type: "local", command: [PROGRAM, "mcp"], enabled: false } } },
      null,
      2,
    ),
  );
  expect(client("opencode")).toMatchObject({ connected: false });
  await connect.connect("opencode");
  expect(at(OPENCODE, "mcp", "open-tally")).toEqual({ type: "local", command: [PROGRAM, "mcp"] });
});

test("uses OpenCode 2's place when the file already does", async () => {
  box.write(OPENCODE, '{\n  "mcp": {\n    "servers": {\n      "other": {}\n    }\n  }\n}\n');
  await connect.connect("opencode");
  expect(at(OPENCODE, "mcp", "servers", "open-tally")).toEqual({
    type: "local",
    command: [PROGRAM, "mcp"],
    codemode: false,
  });
  expect(at(OPENCODE, "mcp", "open-tally")).toBeUndefined();
});

test("removes our entry from every OpenCode file, and adds only to one", async () => {
  const entry = JSON.stringify({
    mcp: { "open-tally": { type: "local", command: [PROGRAM, "mcp"] } },
  });
  box.write(OPENCODE, entry);
  box.write(".config/opencode/opencode.jsonc", entry);
  await connect.disconnect("opencode");
  expect(at(OPENCODE, "mcp", "open-tally")).toBeUndefined();
  expect(at(".config/opencode/opencode.jsonc", "mcp", "open-tally")).toBeUndefined();
});

test("uses the private copy of a Store install of Claude Desktop when it has one", async () => {
  const store = "AppData/Local/Packages/Claude_pzs8sxrjxfjjc/LocalCache/Roaming/Claude";
  box.write(`${store}/claude_desktop_config.json`, "{}\n");
  box.write(DESKTOP, "{}\n");
  await connect.connect("claude-desktop");
  expect(at(`${store}/claude_desktop_config.json`, "mcpServers", "open-tally")).toBeDefined();
  expect(box.read(DESKTOP)).toBe("{}\n");
});

test("a web app of claude.ai is not Claude Desktop", () => {
  mkdirSync(box.path("AppData/Local/Packages/claude.ai-18877962_4k56vfyhbf6dg"), {
    recursive: true,
  });
  expect(client("claude-desktop").installed).toBe(false);
});

test("uses Claude Code's own command when there is one", async () => {
  box.write(CLAUDE, theirs("mcpServers"));
  const exe = box.write(".local/bin/claude.exe", "");
  box.onRun = (command) => {
    const config = JSON.parse(box.read(CLAUDE)) as { mcpServers: Record<string, unknown> };
    if (command[2] === "remove") delete config.mcpServers["open-tally"];
    else config.mcpServers["open-tally"] = JSON.parse(command.at(-1)!);
    box.write(CLAUDE, JSON.stringify(config, null, 2));
    return 0;
  };
  const done = await connect.connect("claude-code");
  expect(done.client.connected).toBe(true);
  expect(done.backupPath).not.toBeNull();
  expect(box.ran).toEqual([
    [exe, "mcp", "add-json", "--scope", "user", "open-tally", expect.stringContaining('"stdio"')],
  ]);
  await connect.disconnect("claude-code");
  expect(box.ran.at(-1)).toEqual([exe, "mcp", "remove", "--scope", "user", "open-tally"]);
  expect(at(CLAUDE, "mcpServers", "open-tally")).toBeUndefined();
});

test("edits the file itself when Claude Code's command does nothing", async () => {
  box.write(CLAUDE, theirs("mcpServers"));
  box.write(".local/bin/claude.exe", "");
  expect((await connect.connect("claude-code")).client.connected).toBe(true);
  expect((await connect.disconnect("claude-code")).client.connected).toBe(false);
  expect(box.read(CLAUDE)).toBe(theirs("mcpServers"));
});

test("follows the folders the apps are told to use", async () => {
  const moved = pc({ PI_CODING_AGENT_DIR: "~/pi here" });
  try {
    moved.write("pi here/settings.json", "{}");
    await new Connect(moved.env).connect("pi");
    expect(moved.read("pi here/mcp.json")).toContain("open-tally");
  } finally {
    moved.remove();
  }
});

test("manual apps only show steps and text to copy", async () => {
  box.write(".codex/config.toml", "");
  expect(client("codex")).toMatchObject({
    installed: true,
    connected: false,
    canAutoConnect: false,
  });
  expect(client("codex").snippet).toContain(`command = ${JSON.stringify(PROGRAM)}`);
  await expect(connect.connect("codex")).rejects.toThrow("by hand");
  await expect(connect.connect("nope")).rejects.toThrow("not known");
  for (const each of connect.list()) ConnectClientSchema.parse(each);
});
