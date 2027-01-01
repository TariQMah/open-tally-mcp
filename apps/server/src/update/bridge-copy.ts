/** Keeps the copy of the program that AI apps start. */
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { VERSION } from "../version.ts";
import { bridgeDir, bridgeExe, launchFile } from "./locations.ts";

/** Leftovers from earlier updates. One still in use by an AI app stays until next time. */
function sweep(dir: string): void {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".old") && !name.endsWith(".new")) continue;
    try {
      rmSync(join(dir, name), { force: true });
    } catch {
      // Still running.
    }
  }
}

/**
 * Windows does not let a running EXE be overwritten or deleted, but does let it be renamed. So the
 * old copy is moved aside, where bridges already running carry on, and the new one takes its name.
 */
export function refreshBridge(data: string, installed: string, version: string = VERSION): void {
  const dir = bridgeDir(data);
  const target = bridgeExe(data);
  mkdirSync(dir, { recursive: true });
  writeFileSync(launchFile(data), JSON.stringify({ exe: installed }));
  // The time too: another build of the same version can have the very same size.
  const { size, mtimeMs } = statSync(installed);
  const stamp = JSON.stringify({ version, size, mtimeMs });
  const stampFile = join(dir, "version.json");
  let same = false;
  try {
    same = readFileSync(stampFile, "utf8") === stamp && statSync(target).isFile();
  } catch {
    // No copy yet.
  }
  if (!same) {
    const fresh = `${target}.${process.pid}.new`;
    copyFileSync(installed, fresh);
    const aside = `${target}.${Date.now()}.old`;
    let moved = false;
    try {
      renameSync(target, aside);
      moved = true;
    } catch {
      // No copy yet.
    }
    try {
      renameSync(fresh, target);
    } catch (failure) {
      if (moved) renameSync(aside, target);
      throw failure;
    }
    writeFileSync(stampFile, stamp);
  }
  sweep(dir);
}
