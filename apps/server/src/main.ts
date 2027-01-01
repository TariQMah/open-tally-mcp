/**
 * Entry point. `serve` (the default) is the background process; `mcp` is the bridge for AI apps
 * that start a program; `tray` is the icon near the clock; `confirm-windows` asks Windows who is at the PC. Nothing may be printed on the bridge's path: its stdout is the protocol.
 */
import { parseArgs } from "./args.ts";
import { createMcpRoutes } from "./mcp/index.ts";
import { runBridge } from "./mcp/bridge.ts";
import { serve } from "./serve.ts";
import { runTray } from "./tray/run.ts";
import { isHook, runHook } from "./update/hooks.ts";
import { bridgeStart } from "./update/start.ts";
import { runWindowsConfirm } from "./windows-confirm/run.ts";

const args = process.argv.slice(2);

// Before anything else: during install, update and uninstall Velopack waits for this to exit.
if (isHook(args)) {
  await runHook(args[0] ?? "");
  process.exit(0);
}

const command = parseArgs(args);

if (command.name === "mcp") {
  await runBridge(bridgeStart());
  process.exit(0);
} else if (command.name === "tray") {
  await runTray();
  process.exit(0);
} else if (command.name === "confirm-windows") {
  await runWindowsConfirm();
  process.exit(0);
} else if (command.name === "serve") {
  await serve({ background: command.background, mcpRoutes: createMcpRoutes });
} else {
  console.error(command.message);
  process.exit(2);
}
