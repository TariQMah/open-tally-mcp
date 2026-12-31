/**
 * Entry point. `serve` (the default) is the background process; `mcp` is the bridge for AI apps
 * that start a program. Nothing may be printed on the bridge's path: its stdout is the protocol.
 */
import { parseArgs } from "./args.ts";
import { createMcpRoutes } from "./mcp/index.ts";
import { runBridge } from "./mcp/bridge.ts";
import { serve } from "./serve.ts";

const command = parseArgs(process.argv.slice(2));

if (command.name === "mcp") {
  await runBridge();
  process.exit(0);
} else if (command.name === "serve") {
  await serve({ background: command.background, mcpRoutes: createMcpRoutes });
} else {
  console.error(command.message);
  process.exit(2);
}
