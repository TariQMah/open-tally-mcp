import { join } from "node:path";

import { createApp } from "./app.ts";
import { loadWebFiles } from "./web.ts";

const PORT = 47800;

// In the EXE the built web page is embedded as "dist" (see scripts/build-exe.ts).
const webDir = Bun.isStandaloneExecutable
  ? join(import.meta.dir, "dist")
  : join(import.meta.dir, "../../web/dist");

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch: createApp(loadWebFiles(webDir)).fetch,
});

console.log(`Open Tally MCP is running at http://127.0.0.1:${server.port}`);
