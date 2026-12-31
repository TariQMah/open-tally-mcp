import { describe, expect, test } from "bun:test";

import { riskOf } from "../src/lib/guard.ts";
import { rememberDraft, takeDraft } from "../src/lib/linkedDraft.ts";
import { searchMasters } from "../src/lib/masters.ts";
import { useDraftsStore } from "../src/stores/drafts.ts";
import { useSettingsStore } from "../src/stores/settings.ts";
import { freshApp } from "./setup.ts";

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("links from AI apps", () => {
  test("remembers the entry for one sign-in, for a while", () => {
    const store = memory();
    rememberDraft("d2", store, 1000);
    expect(takeDraft(store, 2000)).toBe("d2");
    expect(takeDraft(store, 2000)).toBeNull();
    rememberDraft("d2", store, 0);
    expect(takeDraft(store, 60 * 60 * 1000)).toBeNull();
  });

  test("opens a waiting entry, and says when it is handled or gone", async () => {
    freshApp();
    const store = useDraftsStore();
    expect(await store.openLinked("d2")).toBe("open");
    expect(store.canApprove("d2")).toBe(true);
    expect(await store.openLinked("d7")).toBe("handled");
    expect(await store.openLinked("nothing")).toBe("gone");
    await store.refresh();
    expect(store.find("d7")?.status).toBe("failed");
  });
});

describe("an entry with no known result", () => {
  test("can be finished once it was seen, and is left alone when Tally is closed", async () => {
    const api = freshApp();
    const store = useDraftsStore();
    await store.refresh();
    expect(store.canFinish("d6")).toBe(false);
    store.toggle("d6");
    api.state.scenario = "tally-closed";
    const outcome = await store.approve("d6");
    expect(outcome).toMatchObject({ ok: false, stop: true });
    expect(store.notices["d6"]?.text).toContain("Nothing was posted");
    api.state.scenario = "ok";
    expect(store.canFinish("d6")).toBe(true);
    expect((await store.approve("d6")).ok).toBe(true);
    expect(store.find("d6")?.status).toBe("posted");
  });
});

describe("risky settings", () => {
  test("knows what turns on Direct Write or moves Tally", async () => {
    const api = freshApp();
    const store = useSettingsStore();
    await store.load();
    const settings = store.settings!;
    expect(riskOf(settings, { mode: "read_only" })).toMatchObject({ weakens: false });
    expect(riskOf(settings, { logRetentionDays: 30 }).weakens).toBe(true);
    expect(riskOf(settings, { logRetentionDays: null }).weakens).toBe(false);
    expect(riskOf({ ...settings, hideSensitive: true }, { hideSensitive: false }).weakens).toBe(
      true,
    );
    expect(riskOf({ ...settings, editScope: "own" }, { editScope: "any" }).weakens).toBe(true);
    expect(riskOf(settings, { companyModes: { A: "direct" } }).companies).toEqual([]);
    const perCompany = { ...settings, companyModes: { A: "direct" as const } };
    expect(riskOf(perCompany, { perCompanyModesEnabled: true }).companies).toEqual(["A"]);
    expect(riskOf(settings, { tally: { host: "localhost", port: 9001 } }).address).toBe(true);

    api.state.pin = "1234";
    expect(await store.update({ mode: "direct" })).toBe(false);
    expect(await store.update({ mode: "direct", pin: "1234" })).toBe(true);
    expect(store.settings?.mode).toBe("direct");
  });
});

describe("history and pickers", () => {
  test("asks for finished statuses, and finds names unless Tally is closed", async () => {
    const api = freshApp();
    const store = useDraftsStore();
    await store.loadHistory({ status: "failed" });
    expect(store.history.map((draft) => draft.id)).toEqual(["d7"]);
    expect(await searchMasters("ledger", "x", "vehi")).toEqual([
      { name: "Vehicle Expenses", under: "Indirect Expenses" },
    ]);
    api.state.scenario = "tally-closed";
    expect(await searchMasters("group", "x", "")).toBeNull();
  });
});
