import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { refreshBridge } from "./bridge-copy.ts";
import { bridgeExe } from "./locations.ts";

describe("the copy AI apps start", () => {
  test("is replaced by another build of the same version and size", () => {
    const data = mkdtempSync(join(tmpdir(), "otm-copy-"));
    const installed = join(data, "installed.exe");
    const build = (content: string, seconds: number) => {
      writeFileSync(installed, content);
      utimesSync(installed, seconds, seconds);
      refreshBridge(data, installed, "1.0.0");
      return readFileSync(bridgeExe(data), "utf8");
    };
    expect(build("first", 1000)).toBe("first");
    expect(build("again", 2000)).toBe("again");
    rmSync(data, { recursive: true, force: true });
  });
});
