import { describe, expect, test } from "bun:test";

import { savedDifferently, statusLabel } from "../src/lib/format.ts";
import { useDraftsStore } from "../src/stores/drafts.ts";
import { useLogStore } from "../src/stores/log.ts";
import { freshApp } from "./setup.ts";

async function firstWaiting() {
  const store = useDraftsStore();
  await store.refresh();
  const id = store.waiting.find((draft) => draft.validationMessages.length === 0)!.id;
  store.toggle(id);
  return { store, id };
}

describe("what the app says after approving", () => {
  test("shows a likely second copy, and posts only when approved again", async () => {
    const api = freshApp();
    const { store, id } = await firstWaiting();
    api.state.scenario = "duplicate";
    expect((await store.approve(id)).ok).toBe(false);
    expect(store.notices[id]?.text).toContain("duplicate");
    expect(store.canApprove(id)).toBe(false);
    store.markSeen(id);
    expect((await store.approve(id)).ok).toBe(true);
  });

  test("does not call an entry saved differently a plain success", async () => {
    const api = freshApp();
    const { store, id } = await firstWaiting();
    api.state.scenario = "differs";
    await store.approve(id);
    expect(savedDifferently(store.find(id)!)).toBe(true);
    expect(statusLabel(store.find(id)!)).toBe("Saved, check in Tally");
  });

  test("keeps what the log could not remove", async () => {
    const api = freshApp();
    api.state.scenario = "differs";
    const log = useLogStore();
    await log.load();
    await log.remove({ all: true });
    expect(log.removeNote).toContain("could not be removed");
  });
});
