/** Test support: the bridge, starting `app.ts` instead of the real background process. */
import { join } from "node:path";

import { runBridge } from "../bridge.ts";

await runBridge({
  start: () =>
    void Bun.spawn([process.execPath, join(import.meta.dir, "app.ts")], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "inherit",
      detached: true,
    }).unref(),
});
process.exit(0);
