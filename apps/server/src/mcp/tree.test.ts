import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function end(pid: number): void {
  try {
    process.kill(pid);
  } catch {
    // Already gone.
  }
}

test("the app the bridge starts is outside the bridge's process tree", async () => {
  const folder = mkdtempSync(join(tmpdir(), "otm-tree-"));
  const bridge = Bun.spawn([process.execPath, join(import.meta.dir, "testing/launch.ts"), "run"], {
    env: { ...process.env, OTM_DATA_DIR: folder },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  let app = 0;
  try {
    let parent = 0;
    for (let i = 0; i < 100 && app === 0; i++) {
      await Bun.sleep(100);
      try {
        const [pid, ppid] = readFileSync(join(folder, "app.txt"), "utf8").split(" ").map(Number);
        app = pid!;
        parent = ppid!;
      } catch {
        // Not written yet.
      }
    }
    expect(app).toBeGreaterThan(0);
    expect(parent).not.toBe(bridge.pid);

    if (process.platform === "win32") {
      // What Claude Code does when a server has not exited.
      Bun.spawnSync(["taskkill.exe", "/T", "/F", "/PID", String(bridge.pid)]);
    } else {
      bridge.kill("SIGKILL");
    }
    await bridge.exited;
    await Bun.sleep(500);
    expect(running(app)).toBe(true);
  } finally {
    bridge.kill();
    if (app > 0) end(app);
    rmSync(folder, { recursive: true, force: true });
  }
}, 20_000);
