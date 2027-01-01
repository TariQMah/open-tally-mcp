import { describe, expect, test } from "bun:test";

import { setTransport } from "../src/api/client.ts";
import { useConnectStore } from "../src/stores/connect.ts";
import { freshApp } from "./setup.ts";

async function ready() {
  const api = freshApp();
  const store = useConnectStore();
  await store.load();
  const client = (id: string) => store.clients!.find((item) => item.id === id)!;
  return { api, store, client };
}

describe("connect", () => {
  test("separates the apps found from the others", async () => {
    const { store } = await ready();
    expect(store.found.map((item) => item.id)).toContain("claude-desktop");
    expect(store.others.map((item) => item.id)).toEqual(["vscode", "lm-studio"]);
  });

  test("connects and disconnects, saying where the backup is", async () => {
    const { store, client } = await ready();
    await store.connect("claude-desktop");
    expect(client("claude-desktop").connected).toBe(true);
    expect(store.outcomes["claude-desktop"]?.backupPath).toContain("backup");
    await store.disconnect("claude-desktop");
    expect(client("claude-desktop").connected).toBe(false);
    await store.connect("opencode");
    expect(client("opencode").needsRepair).toBe(false);
  });

  test("shows why an app could not be connected", async () => {
    const { store, client } = await ready();
    await store.connect("pi");
    expect(client("pi").connected).toBe(false);
    expect(store.outcomes["pi"]).toMatchObject({ kind: "error" });
    expect(store.outcomes["pi"]?.text).toContain("mistake");
  });

  test("a test that fails is a warning with what to do", async () => {
    const { api, store } = await ready();
    await store.test("claude-code");
    expect(store.outcomes["claude-code"]?.kind).toBe("success");
    api.state.scenario = "tally-closed";
    await store.test("claude-code");
    expect(store.outcomes["claude-code"]).toMatchObject({ kind: "warning" });
  });

  test("a second press while one is on its way does nothing", async () => {
    const { api, store } = await ready();
    let sent = 0;
    setTransport((path, init) => {
      sent++;
      return api.transport(path, init);
    });
    await Promise.all([store.connect("claude-desktop"), store.connect("claude-desktop")]);
    expect(sent).toBe(1);
  });
});
