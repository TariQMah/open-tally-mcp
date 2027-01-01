/**
 * "Test it": starts the same program AI apps are told to start, and asks it for the Tally status.
 * The command comes from us, never from a settings file.
 */
import type { ConnectTestResponse } from "@otm/shared";
import { z } from "zod";

import type { Child, ConnectEnv } from "./env.ts";

export const TEST_TIMEOUT_MS = 30_000;
/** How long the program gets to stop by itself once its input is closed. */
const STOP_MS = 3000;
const MAX_REPLY_CHARS = 1_000_000;

const ReplySchema = z.object({
  id: z.number(),
  result: z
    .object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ text: z.string().optional() })).optional(),
    })
    .optional(),
  error: z.object({ message: z.string() }).optional(),
});
type Reply = z.infer<typeof ReplySchema>;

const REQUESTS = [
  {
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "Open Tally MCP test", version: "1" },
    },
  },
  { method: "notifications/initialized" },
  { id: 2, method: "tools/call", params: { name: "tally_status", arguments: {} } },
];

const failed = (message: string): ConnectTestResponse => ({ ok: false, message });

const NOT_STARTED =
  "The program that AI apps start could not be run. Install Open Tally MCP again. If your " +
  "antivirus program blocked it, allow it there.";

/** The replies on the program's output, one JSON message on each line. */
async function* replies(output: ReadableStream<Uint8Array>): AsyncGenerator<Reply> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of output) {
    buffer += decoder.decode(chunk, { stream: true });
    if (buffer.length > MAX_REPLY_CHARS) return;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        continue;
      }
      const reply = ReplySchema.safeParse(value);
      if (reply.success) yield reply.data;
    }
  }
}

function judge(reply: Reply): ConnectTestResponse {
  if (reply.error) return failed(reply.error.message);
  const text = reply.result?.content?.map((part) => part.text ?? "").join("\n") ?? "";
  if (reply.result?.isError) return failed(`Tally could not be read. ${text}`.trim());
  if (text.includes("No company is open")) {
    return failed(
      "Tally is running, but no company is open. Open a company in Tally, then test again.",
    );
  }
  if (!text.includes("Tally: connected")) {
    return failed("The answer was not understood. Restart Open Tally MCP, then test again.");
  }
  return { ok: true, message: "Working: Open Tally MCP started and read from Tally." };
}

async function talk(child: Child, progress: { started: boolean }): Promise<ConnectTestResponse> {
  const send = (message: object): void =>
    child.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  send(REQUESTS[0]!);
  for await (const reply of replies(child.output)) {
    if (reply.id === 1) {
      if (reply.error) return failed(reply.error.message);
      progress.started = true;
      REQUESTS.slice(1).forEach(send);
    } else if (reply.id === 2) {
      return judge(reply);
    }
  }
  return failed(
    "The program that AI apps start stopped before it answered. Restart Open Tally MCP and test " +
      "again. If it still fails, install it again.",
  );
}

/** Closes the program's input, which asks it to stop, and ends it if it does not. */
async function stop(child: Child): Promise<void> {
  try {
    child.close();
  } catch {
    // It has already gone.
  }
  const stopped = await Promise.race([
    child.exited.then(() => true),
    Bun.sleep(STOP_MS).then(() => false),
  ]);
  if (!stopped) child.kill();
}

export async function testChain(
  env: ConnectEnv,
  timeoutMs: number = TEST_TIMEOUT_MS,
): Promise<ConnectTestResponse> {
  let child: Child;
  try {
    const { command, args } = env.command();
    child = env.start([command, ...args], { ...env.vars });
  } catch {
    return failed(NOT_STARTED);
  }
  const progress = { started: false };
  const timer = Promise.withResolvers<ConnectTestResponse>();
  const timeout = setTimeout(() => {
    timer.resolve(
      failed(
        progress.started
          ? "Tally did not answer in time. Look at the Tally window, close any message or screen " +
              "that is waiting for you, then test again."
          : "The program that AI apps start did not answer in time. Restart the PC and test again.",
      ),
    );
  }, timeoutMs);
  try {
    // A failed write or read means the program has gone.
    return await Promise.race([
      talk(child, progress).catch(() => failed(NOT_STARTED)),
      timer.promise,
    ]);
  } finally {
    clearTimeout(timeout);
    await stop(child);
  }
}
