/**
 * The work of one update on an installed copy. Everything is downloaded and checked in the data
 * folder, so an unchecked file, Velopack's own updater included, never reaches the install folder.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

import { BUILD } from "./build.ts";
import { updateDir } from "./files.ts";
import type { Install } from "./locations.ts";
import { RefusedUpdate, type Engine } from "./updater.ts";
import { findUpdate, sourceFor, type Found } from "./velopack.ts";
import { inspect, refusal } from "./verify.ts";

const fullPackage = (version: string): string => `${BUILD.appId}-${version}-full.nupkg`;

export function velopackEngine(install: Install, data: string, current: string): Engine {
  const staging = join(updateDir(data), "download");
  const packages = join(staging, "packages");
  const stagedUpdateExe = join(staging, "Update.exe");
  const work = join(staging, "check");
  let found: Found | null = null;

  /** A clean folder, with the package now installed as the base for patches. */
  function prepare(): void {
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(packages, { recursive: true });
    copyFileSync(install.updateExe, stagedUpdateExe);
    const base = join(install.root, "packages", fullPackage(current));
    // Without it, Velopack downloads the whole package instead.
    if (existsSync(base)) copyFileSync(base, join(packages, fullPackage(current)));
  }

  return {
    async check() {
      prepare();
      found = await findUpdate(sourceFor(BUILD.updateSource), {
        RootAppDir: install.root,
        UpdateExePath: stagedUpdateExe,
        PackagesDir: packages,
        ManifestPath: join(install.current, "sq.version"),
        CurrentBinaryDir: install.current,
        IsPortable: false,
      });
      return found?.version ?? null;
    },

    async download() {
      if (!found) throw new Error("There is no update to download.");
      await found.download();
      mkdirSync(work, { recursive: true });
      try {
        const files = await inspect(join(packages, found.fileName), work);
        // Velopack has already unpacked the new Update.exe over the staged one. It is one of
        // these files (Squirrel.exe in the package), so it is checked with them.
        const wrong = refusal(files, found.version, BUILD.signer);
        if (wrong !== null) {
          rmSync(staging, { recursive: true, force: true });
          throw new RefusedUpdate(wrong);
        }
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },

    install() {
      if (!found) throw new Error("There is no update to install.");
      const target = join(install.root, "packages", found.fileName);
      renameSync(join(packages, found.fileName), target);
      copyFileSync(stagedUpdateExe, install.updateExe);
      const child = Bun.spawn(
        [
          install.updateExe,
          "apply",
          "--silent",
          "--waitPid",
          String(process.pid),
          "--package",
          target,
          "--",
          "--background",
        ],
        {
          cwd: install.root,
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
          detached: true,
          windowsHide: true,
        },
      );
      child.unref();
      return child.pid;
    },

    /** Downloads and packages of other versions, which would otherwise pile up. */
    tidy() {
      rmSync(staging, { recursive: true, force: true });
      const dir = join(install.root, "packages");
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        if (name.endsWith(".nupkg") && name !== fullPackage(current)) {
          rmSync(join(dir, name), { force: true });
        }
      }
    },
  };
}
