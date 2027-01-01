import { describe, expect, test } from "bun:test";

import { useCompaniesStore } from "../src/stores/companies.ts";
import { useLogStore } from "../src/stores/log.ts";
import { useSessionStore } from "../src/stores/session.ts";
import { useSettingsStore } from "../src/stores/settings.ts";
import { useStatusStore } from "../src/stores/status.ts";
import { DEMO_CODE } from "../mock/api.ts";
import { freshApp } from "./setup.ts";

describe("sign-in", () => {
  test("exchanges the code, and notices when the session ends", async () => {
    const api = freshApp();
    api.state.signedIn = false;
    const session = useSessionStore();
    await session.start(null);
    expect(session.state).toBe("signedOut");
    await session.start(DEMO_CODE);
    expect(session.state).toBe("signedIn");
    api.state.signedIn = false;
    await useStatusStore().refresh();
    expect(session.state).toBe("signedOut");
  });

  test("a wrong PIN is not a sign-out", async () => {
    const api = freshApp();
    const session = useSessionStore();
    await session.start(null);
    api.state.pin = "1234";
    const settings = useSettingsStore();
    await settings.setPin({ currentPin: "0000", newPin: "5678" });
    expect(settings.error).toContain("PIN");
    expect(session.state).toBe("signedIn");
  });
});

describe("notes, settings and log", () => {
  test("deleting the log needs the PIN when one is set", async () => {
    const api = freshApp();
    api.state.pin = "1234";
    const store = useLogStore();
    await store.load();
    expect(await store.remove({ all: true })).toBeNull();
    expect(store.removeError).toContain("PIN");
    expect(await store.remove({ all: true, pin: "1234" })).toBe(4);
  });

  test("adds, accepts and dismisses notes", async () => {
    const api = freshApp();
    const store = useCompaniesStore();
    await store.load();
    const company = store.companies![0]!.name;
    expect(await store.add(company, "   ")).toBe(false);
    expect(await store.add(company, "Freight goes to Freight Inward.")).toBe(true);
    expect(await store.accept("n2")).toBe(true);
    expect(store.notes?.find((note) => note.id === "n2")?.status).toBe("accepted");
    expect(await store.remove("n1")).toBe(true);
    expect(store.notes?.length).toBe(api.state.notes.length);
  });

  test("a partial settings change leaves the rest alone", async () => {
    freshApp();
    const store = useSettingsStore();
    await store.load();
    await store.update({ hideSensitive: true });
    expect(store.settings).toMatchObject({ hideSensitive: true, mode: "approval" });
  });

  test("filters the log and deletes only what is chosen and visible", async () => {
    const api = freshApp();
    const store = useLogStore();
    await store.load();
    store.selected = { l1: true, l3: true };
    store.filters.operation = "create";
    await store.load();
    store.selected = { l1: true, l3: true };
    expect(store.visible.map((entry) => entry.id)).toEqual(["l1", "l4"]);
    expect(store.selectedIds).toEqual(["l1"]);
    expect(await store.remove({ ids: store.selectedIds })).toBe(1);
    expect(api.state.log.map((entry) => entry.id)).toEqual(["l2", "l3", "l4"]);
    store.filters.operation = "";
    await store.load();
    store.filters.search = "vehicle";
    expect(store.visible.map((entry) => entry.id)).toEqual(["l2"]);
  });

  test("marks an entry Tally saved differently", async () => {
    const api = freshApp();
    const draft = api.state.drafts[0]!;
    api.state.drafts[0] = {
      ...draft,
      status: "posted",
      tallyResult: { ok: false, message: "Tally gave it another date." },
    };
    api.state.log[0]!.draftId = draft.id;
    api.state.log[1]!.draftId = api.state.drafts[1]!.id;
    const store = useLogStore();
    await store.load();
    expect(store.entries!.map((entry) => store.savedDifferently(entry))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});
