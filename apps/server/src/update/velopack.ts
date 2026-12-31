/**
 * The three calls used from Velopack's native library. It is loaded by its exact file, because the
 * package's own loader would put the libraries of every platform inside the EXE.
 */
import { z } from "zod";

export interface Locator {
  RootAppDir: string;
  UpdateExePath: string;
  PackagesDir: string;
  ManifestPath: string;
  CurrentBinaryDir: string;
  IsPortable: boolean;
}

export type Source =
  | { kind: "github"; repoUrl: string }
  | { kind: "file"; path: string }
  | { kind: "http"; url: string; options: { Headers: []; TimeoutMilliseconds: number } };

export function sourceFor(address: string): Source {
  if (/^https:\/\/github\.com\//i.test(address)) return { kind: "github", repoUrl: address };
  if (/^https?:\/\//i.test(address)) {
    return { kind: "http", url: address, options: { Headers: [], TimeoutMilliseconds: 600_000 } };
  }
  return { kind: "file", path: address };
}

interface Native {
  js_new_update_manager(source: string, options: string, locator: string): object;
  js_check_for_updates_async(manager: object): Promise<string | null | undefined>;
  js_download_update_async(
    manager: object,
    update: string,
    progress: (percent: number) => void,
  ): Promise<void>;
}

const UpdateSchema = z.looseObject({
  TargetFullRelease: z.looseObject({
    Version: z.string().regex(/^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/),
    FileName: z.string().regex(/^[\w.+-]+\.nupkg$/),
  }),
});

export interface Found {
  version: string;
  fileName: string;
  /** Downloads into the locator's packages folder, by patches where possible. */
  download(): Promise<void>;
}

export async function findUpdate(source: Source, locator: Locator): Promise<Found | null> {
  const native = require("velopack/lib/native/velopack_nodeffi_win_x64_msvc.node") as Native;
  const manager = native.js_new_update_manager(JSON.stringify(source), "", JSON.stringify(locator));
  const json = await native.js_check_for_updates_async(manager);
  if (!json) return null;
  const update = UpdateSchema.parse(JSON.parse(json));
  return {
    version: update.TargetFullRelease.Version,
    fileName: update.TargetFullRelease.FileName,
    download: () => native.js_download_update_async(manager, json, () => {}),
  };
}
