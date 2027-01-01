/**
 * The `mcp` command: a thin pipe between an AI app that starts a program (stdio) and the running
 * background process (HTTP). It holds no state of its own apart from the protocol version, so the
 * background process can restart at any time. Only protocol messages are written to stdout.
 */
import { dirname, join } from "node:path";

import { PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server";
import { z } from "zod";

import {
  proveListener,
  readConnection,
  wasQuit,
  type Connection,
  type Listener,
} from "../connection.ts";

/** The argument that starts the background process without opening a browser. */
export const BACKGROUND_FLAG = "--background";

type Found = Pick<Connection, "port" | "mcpToken" | "proofKey">;

export interface BridgeOptions {
  input?: ReadableStream<Uint8Array>;
  write?: (line: string) => void;
  /** Where the running app is, or `null` when it has not written that yet. */
  connection?: () => Found | null;
  /** The user chose "Quit" and the app has not been started since. */
  quit?: () => boolean;
  /** Starts the background process. Must not write to this process's stdout. */
  start?: () => void;
  /** How long to wait for the background process to answer after starting it. */
  startTimeoutMs?: number;
}

type Id = string | number;

interface Message {
  id?: Id;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
}

/** Set for the short-lived go-between: the command it must start, as a JSON array. */
const LAUNCH_ENV = "OTM_LAUNCH";
const CommandSchema = z.array(z.string()).min(1);

/** This program, from the EXE or from source, with one argument. */
function ownCommand(argument: string): string[] {
  return Bun.isStandaloneExecutable
    ? [process.execPath, argument]
    : [process.execPath, join(import.meta.dir, "../main.ts"), argument];
}

function spawnDetached(command: string[], env: Record<string, string | undefined>): void {
  Bun.spawn(command, {
    cwd: dirname(command[0]!),
    env,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    detached: true,
    windowsHide: true,
  }).unref();
}

/**
 * Starts a program through a go-between that exits at once. AI apps may end the whole process tree
 * of the program they started. Detaching is not enough on Windows, where the tree follows parent
 * process ids; with the go-between gone, the chain from here to the program is broken.
 *
 * A Windows job object that kills on close and allows no silent breakaway still ends it.
 */
export function spawnOutsideTree(command: string[], goBetween: string[] = ownCommand("mcp")): void {
  spawnDetached(goBetween, { ...process.env, [LAUNCH_ENV]: JSON.stringify(command) });
}

/** True when this process is the go-between: it has started the program and must now exit. */
export function launchIfAsked(): boolean {
  const asked = process.env[LAUNCH_ENV];
  if (!asked) return false;
  const env = { ...process.env };
  delete env[LAUNCH_ENV];
  spawnDetached(CommandSchema.parse(JSON.parse(asked)), env);
  return true;
}

function startBackground(): void {
  spawnOutsideTree(ownCommand(BACKGROUND_FLAG));
}

/** Header values must be plain ASCII; the protocol wraps anything else like this. */
function headerValue(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value) && value === value.trim()) return value;
  return `=?base64?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

/** Nothing reached the app, so sending again cannot do anything twice. */
function neverSent(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
  return code === "ConnectionRefused" || code === "ECONNREFUSED";
}

class BridgeError extends Error {}

const NOT_RUNNING =
  "Open Tally MCP is not running and could not be started. Start it from the Windows Start " +
  "menu, then try again.";
const NOT_OURS =
  "Nothing was sent: the program answering for Open Tally MCP on this computer could not show " +
  "that it is Open Tally MCP. If it was just updated, quit it and start it again. Otherwise " +
  "another program may be using its place: ask whoever looks after this computer.";

/**
 * After the user has quit the app, only a request that asks it for something starts it again.
 * Notifications, pings and the open channel for the app's own news come by themselves.
 */
function needsApp({ id, method }: Message): boolean {
  if (id === undefined || method === undefined) return false;
  return method !== "ping" && method !== "subscriptions/listen";
}

const QUIT_MESSAGE =
  "Open Tally MCP was quit. It starts again when it is next used, or from the Windows Start menu.";

export async function runBridge(options: BridgeOptions = {}): Promise<void> {
  if (launchIfAsked()) return;
  const input = options.input ?? Bun.stdin.stream();
  const write = options.write ?? ((line: string) => void process.stdout.write(line));
  const connection = options.connection ?? (() => readConnection());
  const start = options.start ?? startBackground;
  const quit = options.quit ?? (() => wasQuit());
  const startTimeoutMs = options.startTimeoutMs ?? 20_000;

  let protocolVersion: string | undefined;
  let clientName: string | undefined;
  let starting: Promise<void> | undefined;
  const running = new Map<Id, { abort: AbortController; done: Promise<void>; listen: boolean }>();

  const send = (message: unknown): void => write(`${JSON.stringify(message)}\n`);
  const fail = (id: Id | null, message: string, code = -32603): void =>
    send({ jsonrpc: "2.0", id, error: { code, message } });

  /** Where the app is, once the listener there has shown that it is the app. */
  async function locate(): Promise<Found | Exclude<Listener, "ours">> {
    let found = connection();
    while (found) {
      const listener = await proveListener(found);
      if (listener === "ours") return found;
      // The app may have restarted since the file was read.
      const again = listener === "stranger" ? connection() : null;
      if (!again || again.proofKey === found.proofKey) return listener;
      found = again;
    }
    return "nobody";
  }

  const healthy = async (): Promise<boolean> => typeof (await locate()) !== "string";

  /** Starts the app once, however many requests are waiting for it. */
  function ensureRunning(): Promise<void> {
    starting ??= (async () => {
      let at = await locate();
      const deadline = Date.now() + startTimeoutMs;
      if (at === "nobody") start();
      while (at === "nobody" && Date.now() < deadline) {
        await Bun.sleep(100);
        at = await locate();
      }
      if (at === "stranger") throw new BridgeError(NOT_OURS);
      if (at === "nobody") throw new BridgeError(NOT_RUNNING);
    })().finally(() => {
      starting = undefined;
    });
    return starting;
  }

  async function post(message: Message, signal: AbortSignal): Promise<Response> {
    const envelope = (message.params?._meta as Record<string, unknown> | undefined)?.[
      PROTOCOL_VERSION_META_KEY
    ];
    let restarted = false;
    let renewed = false;
    let waits = 0;
    for (;;) {
      // Asked before every request: the program listening can change between two of them.
      const found = await locate();
      if (typeof found === "string") {
        if (++waits > 2) throw new BridgeError(NOT_RUNNING);
        await ensureRunning();
        continue;
      }
      const headers = new Headers({
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${found.mcpToken}`,
      });
      if (typeof envelope === "string") {
        headers.set("mcp-protocol-version", envelope);
        headers.set("mcp-method", message.method ?? "");
        const params = message.params;
        const name = message.method === "resources/read" ? params?.uri : params?.name;
        if (typeof name === "string") headers.set("mcp-name", headerValue(name));
      } else if (protocolVersion && message.method !== "initialize") {
        headers.set("mcp-protocol-version", protocolVersion);
      }
      if (clientName) headers.set("x-otm-client", headerValue(clientName));

      let response: Response;
      try {
        response = await fetch(`http://127.0.0.1:${found.port}/mcp`, {
          method: "POST",
          headers,
          body: JSON.stringify(message),
          signal,
          // A connection kept from before a restart would look like a lost request.
          keepalive: false,
          // A change can wait for Tally for a long time.
          timeout: false,
        });
      } catch (error) {
        if (signal.aborted) throw error;
        if (neverSent(error) && !restarted) {
          restarted = true;
          await ensureRunning();
          continue;
        }
        throw new BridgeError(
          "The connection to Open Tally MCP broke before it replied. If this was a change, check " +
            "with search_vouchers or get_draft whether it happened before sending it again.",
        );
      }
      // The token changes when the app restarts.
      if (response.status === 401 && !renewed) {
        renewed = true;
        await response.body?.cancel();
        continue;
      }
      return response;
    }
  }

  /** Writes every message of a reply to stdout. Returns whether one answered `id`. */
  async function relay(response: Response, id: Id | undefined): Promise<boolean> {
    let answered = false;
    const forward = (text: string): void => {
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        return;
      }
      for (const item of Array.isArray(data) ? data : [data]) {
        if (typeof item !== "object" || item === null || !("jsonrpc" in item)) continue;
        const reply = item as Message;
        if (id !== undefined && reply.id === id && !reply.method) {
          answered = true;
          const version = reply.result?.protocolVersion;
          if (typeof version === "string") protocolVersion = version;
        }
        send(item);
      }
    };

    if (!response.headers.get("content-type")?.includes("text/event-stream")) {
      forward(await response.text());
      return answered;
    }
    const decoder = new TextDecoder();
    let buffer = "";
    let data: string[] = [];
    for await (const chunk of response.body ?? []) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
        else if (line === "" && data.length > 0) {
          forward(data.join("\n"));
          data = [];
        }
      }
    }
    return answered;
  }

  async function handle(message: Message, abort: AbortController): Promise<void> {
    const id = message.method === undefined ? undefined : message.id;
    if (!needsApp(message) && quit() && !(await healthy())) {
      if (id === undefined) return;
      if (message.method === "ping") send({ jsonrpc: "2.0", id, result: {} });
      else fail(id, QUIT_MESSAGE);
      return;
    }
    try {
      const response = await post(message, abort.signal);
      const answered = await relay(response, id);
      if (id !== undefined && !answered && !abort.signal.aborted) {
        fail(id, `Open Tally MCP answered with an error (HTTP ${response.status}).`);
      }
    } catch (error) {
      if (id === undefined || abort.signal.aborted) return;
      fail(
        id,
        error instanceof BridgeError
          ? error.message
          : "The connection to Open Tally MCP broke before the reply was complete. If this was a " +
              "change, check whether it happened before sending it again.",
      );
    }
  }

  async function accept(line: string): Promise<void> {
    let message: Message;
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
      message = parsed as Message;
    } catch {
      fail(null, "That line was not a JSON-RPC message.", -32700);
      return;
    }
    if (message.method === "notifications/cancelled") {
      const requestId = message.params?.requestId as Id | undefined;
      if (requestId !== undefined) running.get(requestId)?.abort.abort();
    }
    if (message.method === "initialize") {
      const info = message.params?.clientInfo as { name?: unknown } | undefined;
      if (typeof info?.name === "string") clientName = info.name.slice(0, 100);
    }
    const abort = new AbortController();
    const done = handle(message, abort);
    const id = message.method === undefined ? undefined : message.id;
    if (id !== undefined) {
      running.set(id, { abort, done, listen: message.method === "subscriptions/listen" });
      void done.finally(() => running.delete(id));
    }
    // The handshake sets the version that later messages must name.
    if (message.method === "initialize") await done;
  }

  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of input) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim() !== "") await accept(line.trim());
    }
  }

  // The app has closed the pipe. Give replies already on the way a moment, then stop.
  const replies = [...running.values()].filter((r) => !r.listen).map((r) => r.done);
  await Promise.race([Promise.all(replies), Bun.sleep(2000)]);
  for (const { abort } of running.values()) abort.abort();
  // The process exits right after this, so what was written must have left.
  if (!options.write) await new Promise((resolve) => process.stdout.write("", resolve));
}
