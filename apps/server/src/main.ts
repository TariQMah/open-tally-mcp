import { join } from "node:path";

import { createApp } from "./app.ts";
import { embeddedWebFiles, loadWebFiles } from "./web.ts";

const PORT = 47800;

// In the EXE the built web page is embedded (see scripts/build-exe.ts).
const webFiles = Bun.isStandaloneExecutable
  ? embeddedWebFiles(Bun.embeddedFiles)
  : loadWebFiles(join(import.meta.dir, "../../web/dist"));

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch: createApp(webFiles).fetch,
});

console.log(`Open Tally MCP is running at http://127.0.0.1:${server.port}`);
