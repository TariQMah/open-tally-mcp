/** The Connect buttons: who is connected, and adding or removing our one entry. */
import type { ConnectActionResponse, ConnectClient, ConnectTestResponse } from "@otm/shared";

import { SKILL_FILES } from "../mcp/skills.ts";
import { testChain } from "./check.ts";
import {
  AUTO_APPS,
  isObject,
  MANUAL_APPS,
  SERVER_NAME,
  type AutoApp,
  type FileView,
  type ManualApp,
} from "./apps.ts";
import { systemEnv, type Command, type ConnectEnv } from "./env.ts";
import { backUp, ConnectError, readDoc, writeDoc, type Doc } from "./files.ts";
import { parseJsonc, removeProperty, setProperty } from "./jsonc.ts";
import { installSkill, refreshSkill, removeSkill, type SkillFiles } from "./skill.ts";

/** `repair`: our program at another path. `other`: an entry with our name that we did not write. */
export type EntryState = "current" | "repair" | "disabled" | "other";

export interface Entry {
  doc: Doc;
  path: readonly string[];
  value: Record<string, unknown>;
  start: Command | null;
  state: EntryState;
}

interface Seen {
  views: (FileView & { doc: Doc })[];
  /** Every copy of our name, the one the app uses first. */
  entries: Entry[];
}

const OFF_KEYS = ["disabled", "enabled"] as const;
const ATTEMPTS = 3;

const samePath = (env: ConnectEnv, a: string, b: string): boolean =>
  env.platform === "win32"
    ? a.replaceAll("/", "\\").toLowerCase() === b.replaceAll("/", "\\").toLowerCase()
    : a === b;

/** Whether this starts our program, wherever it is. */
function isOurProgram({ command, args }: Command): boolean {
  const name = command.split(/[\\/]/).at(-1) ?? "";
  if (/^open-tally-mcp(-aot)?(\.exe)?$/i.test(name)) return args.length === 1 && args[0] === "mcp";
  // Run from source, during development.
  return (
    args.length === 2 && args[1] === "mcp" && /apps[\\/]server[\\/]src[\\/]main\.ts$/.test(args[0]!)
  );
}

function stateOf(
  env: ConnectEnv,
  value: Record<string, unknown>,
  start: Command | null,
): EntryState {
  if (!start) return "other";
  const wanted = env.command();
  const current =
    samePath(env, start.command, wanted.command) &&
    start.args.length === wanted.args.length &&
    start.args.every((arg, i) => samePath(env, arg, wanted.args[i]!));
  if (!current && !isOurProgram(start)) return "other";
  if (value.disabled === true || value.enabled === false) return "disabled";
  return current ? "current" : "repair";
}

/** Reads a file's settings. Throws for anything we could not put back the way it was. */
function view(app: AutoApp, file: string): FileView & { doc: Doc } {
  const doc = readDoc(file);
  const exists = doc.bytes !== null;
  if (doc.text.trim() === "") return { file, exists, doc, value: {} };
  const refuse = (why: string): never => {
    throw new ConnectError(`${why} Open Tally MCP left it as it is: ${file}`);
  };
  let value: unknown;
  try {
    value = app.strict ? JSON.parse(doc.text) : parseJsonc(doc.text).value;
  } catch {
    refuse(`${app.name}'s settings file has a mistake in it and cannot be read.`);
  }
  if (!isObject(value)) return refuse(`${app.name}'s settings file is not in the expected form.`);
  for (const path of app.paths) {
    let node: unknown = value;
    for (const key of path.slice(0, -1)) {
      node = isObject(node) ? node[key] : undefined;
      if (node !== undefined && !isObject(node)) {
        refuse(`${app.name}'s settings file is not in the expected form.`);
      }
    }
  }
  return { file, exists, doc, value };
}

function look(env: ConnectEnv, app: AutoApp): Seen {
  const views = app.files(env).map((file) => view(app, file));
  const entries: Entry[] = [];
  for (const { doc, value } of views) {
    for (const path of app.paths) {
      let node: unknown = value;
      for (const key of path) node = isObject(node) ? node[key] : undefined;
      // `mcp.servers` is not a server of ours, and neither is anything that is not a group.
      if (node === undefined) continue;
      const entry = isObject(node) ? node : {};
      const start = app.read(entry);
      entries.push({ doc, path, value: entry, start, state: stateOf(env, entry, start) });
    }
  }
  return { views, entries };
}

const isOurs = (entry: Entry): boolean => entry.state !== "other";

export class Connect {
  private queue: Promise<unknown> = Promise.resolve();
  private testing: Promise<ConnectTestResponse> | undefined;

  constructor(
    readonly env: ConnectEnv = systemEnv(),
    private readonly skills: SkillFiles = SKILL_FILES,
  ) {}

  list(): ConnectClient[] {
    return [
      ...AUTO_APPS.map((app) => this.describe(app)),
      ...MANUAL_APPS.map((app) => this.describeManual(app)),
    ];
  }

  /** The entry the app will use, or `undefined`. */
  entry(id: string): Entry | undefined {
    return look(this.env, this.autoApp(id)).entries[0];
  }

  /** Adds our entry, and the guidance skill where the app has skills. */
  connect(id: string): Promise<ConnectActionResponse> {
    return this.inTurn(async () => {
      const app = this.autoApp(id);
      const done = await this.add(app);
      return { ...done, message: done.message + this.addSkill(app) };
    });
  }

  disconnect(id: string): Promise<ConnectActionResponse> {
    return this.inTurn(async () => {
      const app = this.autoApp(id);
      const done = await this.remove(app);
      return { ...done, message: done.message + this.dropSkill(app) };
    });
  }

  /** Brings the skills we installed up to this version, after an update. */
  refreshSkills(): void {
    for (const app of AUTO_APPS) {
      try {
        if (app.skillDir) refreshSkill(app.skillDir(this.env), this.skills);
      } catch {
        // A folder that cannot be written keeps the older copy; the next start tries again.
      }
    }
  }

  /** What to add to the message. The skill is extra help, so a failure does not undo the rest. */
  private addSkill(app: AutoApp): string {
    const dir = app.skillDir?.(this.env);
    if (!dir) return "";
    try {
      return installSkill(dir, this.skills) === "installed"
        ? ""
        : ` Your own or changed copy of the open-tally skill was left as it is: ${dir}`;
    } catch {
      return ` The open-tally skill, which is extra guidance for the AI, could not be saved in ${dir}.`;
    }
  }

  private dropSkill(app: AutoApp): string {
    const dir = app.skillDir?.(this.env);
    if (!dir) return "";
    try {
      return removeSkill(dir) === "kept"
        ? ` The open-tally skill was changed after it was installed, so it was left in ${dir}.`
        : "";
    } catch {
      return ` The open-tally skill could not be removed from ${dir}. You can delete that folder.`;
    }
  }

  /** Checks the app's entry, then that our program starts and can read Tally. */
  async test(id: string): Promise<ConnectTestResponse> {
    this.known(id);
    const app = AUTO_APPS.find((a) => a.id === id);
    if (app) {
      const { connected, needsRepair, problem } = this.describe(app);
      if (problem) return { ok: false, message: problem };
      if (!connected && !needsRepair) {
        return { ok: false, message: `${app.name} is not connected yet. Press Connect first.` };
      }
    }
    // One run answers everyone who asks meanwhile.
    this.testing ??= testChain(this.env).finally(() => {
      this.testing = undefined;
    });
    const result = await this.testing;
    if (!result.ok) return result;
    const name = app?.name ?? MANUAL_APPS.find((a) => a.id === id)!.name;
    return {
      ok: true,
      message: `${result.message} Now restart ${name} if you have not, and ask it for the Tally status.`,
    };
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private known(id: string): void {
    if (![...AUTO_APPS, ...MANUAL_APPS].some((app) => app.id === id)) {
      throw new ConnectError("That AI app is not known.", 404);
    }
  }

  private autoApp(id: string): AutoApp {
    const app = AUTO_APPS.find((a) => a.id === id);
    if (app) return app;
    const manual = MANUAL_APPS.find((a) => a.id === id);
    if (manual) {
      throw new ConnectError(`${manual.name} is set up by hand. Follow the steps shown.`);
    }
    throw new ConnectError("That AI app is not known.", 404);
  }

  private describe(app: AutoApp): ConnectClient {
    const installed = app.installed(this.env);
    let entry: Entry | undefined;
    let problem: string | undefined;
    try {
      entry = look(this.env, app).entries[0];
    } catch (failure) {
      if (!(failure instanceof ConnectError)) throw failure;
      problem = failure.message;
    }
    if (entry?.state === "other") {
      problem = `${app.name} already has a setting called ${SERVER_NAME} that Open Tally MCP did not write.`;
    }
    if (entry?.state === "disabled") {
      problem = `Open Tally MCP is switched off in ${app.name}. Press Connect to switch it on.`;
    }
    if (entry?.state === "repair") {
      problem = `${app.name} points to an old location of Open Tally MCP. Press Repair.`;
    }
    return {
      id: app.id,
      name: app.name,
      installed,
      connected: entry?.state === "current" || entry?.state === "repair",
      canAutoConnect: installed,
      needsRepair: entry?.state === "repair",
      restartNeeded: true,
      restartHint: app.restart,
      ...(problem ? { problem } : {}),
      steps: app.steps,
      snippet: app.snippet(this.env.command()),
    };
  }

  private describeManual(app: ManualApp): ConnectClient {
    return {
      id: app.id,
      name: app.name,
      installed: app.installed(this.env),
      // We do not read these apps' files, so we cannot tell.
      connected: false,
      canAutoConnect: false,
      needsRepair: false,
      restartNeeded: true,
      steps: app.steps,
      snippet: app.snippet(this.env.command()),
    };
  }

  private async add(app: AutoApp): Promise<ConnectActionResponse> {
    if (!app.installed(this.env)) {
      throw new ConnectError(`${app.name} was not found on this PC.`);
    }
    const start = this.env.command();
    let firstBackup: string | null = null;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const { views, entries } = look(this.env, app);
      const found = entries[0];
      if (found?.state === "other") {
        throw new ConnectError(
          `${app.name} already has a setting called ${SERVER_NAME} that Open Tally MCP did not ` +
            `write, so it was left as it is. Remove or rename it, then try again: ${found.doc.path}`,
        );
      }
      if (found?.state === "current") {
        const message =
          attempt === 0
            ? `${app.name} is already connected.`
            : `${app.name} is now connected. ${app.restart}`;
        return { client: this.describe(app), message, backupPath: firstBackup };
      }

      const place = found ? { file: found.doc.path, path: found.path } : app.place(views);
      const doc = found?.doc ?? views.find((v) => v.file === place.file)!.doc;
      const before = doc.text.trim() === "" ? "{}\n" : doc.text;
      let text = before;
      let entry: Record<string, unknown>;
      if (found) {
        // One setting at a time, so that what the user added to our entry stays as it was.
        const fields = app.startFields(start);
        entry = { ...found.value, ...fields };
        for (const [key, value] of Object.entries(fields)) {
          if (JSON.stringify(found.value[key]) === JSON.stringify(value)) continue;
          text = setProperty(text, [...place.path, key], value);
        }
        if (found.state === "disabled") {
          for (const key of OFF_KEYS) {
            delete entry[key];
            text = removeProperty(text, [...place.path, key]);
          }
        }
      } else {
        entry = app.create(start, place.path);
        text = setProperty(text, place.path, entry);
      }

      const cli = app.cli?.(this.env);
      if (cli) {
        firstBackup ??= await backUp(this.env, doc);
        if (found) await this.runCli(cli, ["remove", "--scope", "user", SERVER_NAME]);
        await this.runCli(cli, ["add-json", "--scope", "user", SERVER_NAME, JSON.stringify(entry)]);
        if (look(this.env, app).entries[0]?.state === "current") continue;
        // The command did not do it, so edit the file as it is now.
        const now = view(app, doc.path);
        text = setProperty(now.doc.text.trim() === "" ? "{}\n" : now.doc.text, place.path, entry);
        const written = await writeDoc(this.env, now.doc, text);
        if (!written.changedMeanwhile) firstBackup ??= written.backup;
        continue;
      }

      const written = await writeDoc(this.env, doc, text);
      if (!written.changedMeanwhile) firstBackup ??= written.backup;
    }
    if (look(this.env, app).entries[0]?.state === "current") {
      return {
        client: this.describe(app),
        message: `${app.name} is now connected. ${app.restart}`,
        backupPath: firstBackup,
      };
    }
    throw new ConnectError(
      `${app.name} keeps changing its settings file. Close ${app.name} and try again.`,
    );
  }

  private async remove(app: AutoApp): Promise<ConnectActionResponse> {
    let firstBackup: string | null = null;
    let removed = false;
    // One turn for each copy of the entry, and a few more for files that change meanwhile.
    for (let turn = 0; turn < ATTEMPTS * 2; turn++) {
      const { entries } = look(this.env, app);
      const ours = entries.find(isOurs);
      if (!ours) {
        const message = removed
          ? `${app.name} is disconnected. ${app.restart}`
          : entries.length > 0
            ? `The ${SERVER_NAME} setting in ${app.name} was not written by Open Tally MCP, so it was left as it is.`
            : `${app.name} was not connected. Nothing was changed.`;
        return { client: this.describe(app), message, backupPath: firstBackup };
      }
      removed = true;
      const cli = app.cli?.(this.env);
      if (cli) {
        firstBackup ??= await backUp(this.env, ours.doc);
        await this.runCli(cli, ["remove", "--scope", "user", SERVER_NAME]);
        if (!look(this.env, app).entries.some(isOurs)) continue;
      }
      const now = view(app, ours.doc.path);
      const written = await writeDoc(this.env, now.doc, removeProperty(now.doc.text, ours.path));
      if (!written.changedMeanwhile) firstBackup ??= written.backup;
    }
    throw new ConnectError(
      `${app.name} keeps changing its settings file. Close ${app.name} and try again.`,
    );
  }

  private async runCli(cli: string, args: string[]): Promise<void> {
    // The result is read from the file, so a failure here needs no handling of its own.
    await this.env.run([cli, "mcp", ...args], { ...this.env.vars }).catch(() => undefined);
  }
}
