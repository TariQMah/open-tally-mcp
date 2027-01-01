import { describe, expect, test } from "bun:test";

import type { Draft, LogEntry } from "@otm/shared";

import { logDecision, logOutcomeLabel, logOutcomeTone, statusLabel } from "../src/lib/format.ts";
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

  test("shows the app's mark on an entry Tally saved differently", async () => {
    const api = freshApp();
    api.state.log[0]!.savedDifferently = true;
    const store = useLogStore();
    await store.load();
    const [first, second, , failed] = store.entries!;
    expect([first!, second!, failed!].map(logOutcomeLabel)).toEqual([
      "Saved, check in Tally",
      "Saved in Tally",
      "Not saved",
    ]);
    expect([first!, second!].map(logOutcomeTone)).toEqual(["unknown", "posted"]);
  });

  test("calls an entry that is not finished by one name everywhere", () => {
    const entry = { outcome: "unknown", savedDifferently: false } as LogEntry;
    const draft = { status: "unknown", tallyResult: null } as Draft;
    expect([logOutcomeLabel(entry), statusLabel(draft)]).toEqual(["Not finished", "Not finished"]);
  });

  test("shows a rejected record as such, and can filter for it", async () => {
    const api = freshApp();
    api.state.log[0] = { ...api.state.log[0]!, outcome: "rejected", approvedBy: null };
    const store = useLogStore();
    store.filters.outcome = "rejected";
    await store.load();
    expect(store.entries!.map((e) => e.id)).toEqual(["l1"]);
    const [entry] = store.entries!;
    expect([logOutcomeLabel(entry!), logDecision(entry!)]).toEqual([
      "Rejected",
      "Rejected in the web page",
    ]);
  });
});

describe("a forgotten PIN", () => {
  test("is removed only when Windows confirms, and the reset is shown until read", async () => {
    const api = freshApp();
    api.state.pin = "1234";
    api.state.settings = { ...api.state.settings, mode: "direct", approvalPinEnabled: true };
    const settings = useSettingsStore();
    const status = useStatusStore();

    api.state.windowsConfirms = false;
    expect(await settings.resetPin()).toBe(false);
    expect(settings.error).toContain("unchanged");
    expect(settings.resetting).toBe(false);
    expect(api.state.pin).toBe("1234");

    api.state.windowsConfirms = true;
    expect(await settings.resetPin()).toBe(true);
    expect(settings.settings).toMatchObject({ approvalPinEnabled: false, mode: "approval" });
    await status.refresh();
    expect(status.status?.pinReset).toMatchObject({ directWriteTurnedOff: true, seen: false });

    await settings.resetNoticeSeen();
    await status.refresh();
    expect(status.status?.pinReset?.seen).toBe(true);
  });
});
