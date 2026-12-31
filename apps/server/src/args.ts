export const BACKGROUND = "--background";

export type Command =
  { name: "serve"; background: boolean } | { name: "mcp" } | { name: "invalid"; message: string };

export function parseArgs(args: readonly string[]): Command {
  const [first, ...rest] = args;
  if (first === "mcp" && rest.length === 0) return { name: "mcp" };
  const flags = first === "serve" ? rest : args;
  if (flags.every((f) => f === BACKGROUND)) {
    return { name: "serve", background: flags.length > 0 };
  }
  return {
    name: "invalid",
    message: `Unknown option. Use: open-tally-mcp [serve] [${BACKGROUND}], or open-tally-mcp mcp.`,
  };
}
