/**
 * Stand-in for the process tree test. As the "bridge" it starts the app the real way and stays
 * alive; as the go-between it starts the app; as the app it writes its process id.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { launchIfAsked, spawnOutsideTree } from "../bridge.ts";

const [role] = process.argv.slice(2);
const self = [process.execPath, import.meta.path];

if (role === "app") {
  const folder = process.env.OTM_DATA_DIR!;
  writeFileSync(join(folder, "app.txt"), `${process.pid} ${process.ppid}`);
  await Bun.sleep(30_000);
} else if (!launchIfAsked()) {
  spawnOutsideTree([...self, "app"], self);
  await Bun.sleep(30_000);
}
