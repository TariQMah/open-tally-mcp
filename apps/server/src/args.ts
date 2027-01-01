import { COMMAND } from "./windows-confirm/ask.ts";

export const BACKGROUND = "--background";

export type Command =
  | { name: "serve"; background: boolean }
  | { name: "mcp" }
  | { name: "tray" }
  | { name: "confirm-windows" }
  | { name: "invalid"; message: string };

export function parseArgs(args: readonly string[]): Command {
  const [first, ...rest] = args;
  if (first === "mcp" && rest.length === 0) return { name: "mcp" };
  if (first === "tray" && rest.length === 0) return { name: "tray" };
  if (first === COMMAND && rest.length === 0) return { name: "confirm-windows" };
  const flags = first === "serve" ? rest : args;
  if (flags.every((f) => f === BACKGROUND)) {
    return { name: "serve", background: flags.length > 0 };
  }
  return {
    name: "invalid",
    message: `Unknown option. Use: open-tally-mcp [serve] [${BACKGROUND}], or open-tally-mcp mcp.`,
  };
}
