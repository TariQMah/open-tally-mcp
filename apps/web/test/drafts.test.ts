import { describe, expect, test } from "bun:test";
import { DraftSchema } from "@otm/shared";

import { setTransport } from "../src/api/client.ts";
import { useDraftsStore } from "../src/stores/drafts.ts";
import { freshApp } from "./setup.ts";

async function ready() {
  const api = freshApp();
  const store = useDraftsStore();
  await store.refresh();
  /** Another change to the entry, from somewhere else. */
  const changeElsewhere = (id: string) => {
    api.state.drafts = api.state.drafts.map((draft) =>
      draft.id === id
        ? DraftSchema.parse({
            ...draft,
            revision: draft.revision + 1,
            updatedAt: "2027-01-01T09:00:00.000Z",
          })
        : draft,
    );
  };
  return { api, store, changeElsewhere };
}

describe("waiting entries", () => {
  test("lists waiting and unsure entries, not finished ones", async () => {
    const { store } = await ready();
    expect(store.waiting.map((draft) => draft.id)).toEqual(["d1", "d2", "d3", "d4", "d5"]);
    expect(store.unsure.map((draft) => draft.id)).toEqual(["d6"]);
  });

  test("only entries that were opened can be approved", async () => {
    const { api, store } = await ready();
    expect(store.canApprove("d1")).toBe(false);
    expect((await store.approve("d1")).ok).toBe(false);
    expect(api.state.approvals).toEqual([]);
    store.toggle("d1");
    expect(store.canApprove("d1")).toBe(true);
    expect((await store.approve("d1")).ok).toBe(true);
    expect(store.find("d1")?.status).toBe("posted");
    await store.refresh();
    expect(store.find("d1")?.status).toBe("posted");
    store.dismiss("d1");
    expect(store.find("d1")).toBeUndefined();
  });

  test("sends the revision the user saw, not a newer one fetched in the background", async () => {
    const { api, store, changeElsewhere } = await ready();
    store.toggle("d1");
    changeElsewhere("d1");
    await store.refresh();
    expect(store.changedSinceSeen("d1")).toBe(true);
    expect(store.canApprove("d1")).toBe(false);
    // Even if asked directly, the old revision goes out and is refused.
    const outcome = await store.approve("d1");
    expect(outcome.ok).toBe(false);
    expect(api.state.approvals).toEqual([{ id: "d1", revision: 1 }]);
    expect(store.notices["d1"]?.text).toContain("changed while you were looking");
    // Closing and opening does not count as having checked it.
    store.toggle("d1");
    store.toggle("d1");
    expect(store.canApprove("d1")).toBe(false);
    store.markSeen("d1");
    expect((await store.approve("d1")).ok).toBe(true);
  });

  test("cancelling an edit does not count as checking a newer version", async () => {
    const { store, changeElsewhere } = await ready();
    store.toggle("d1");
    store.startEdit("d1");
    changeElsewhere("d1");
    await store.refresh();
    store.cancelEdit("d1");
    expect(store.canApprove("d1")).toBe(false);
    expect(store.changedSinceSeen("d1")).toBe(true);
    store.startEdit("d1");
    changeElsewhere("d1");
    await store.refresh();
    store.useNewVersion("d1");
    expect(store.canApprove("d1")).toBe(true);
  });

  test("says which entry was left out of a bulk approval", async () => {
    const { api, store, changeElsewhere } = await ready();
    store.toggle("d1");
    changeElsewhere("d1");
    await store.refresh();
    await store.approveMany(["d1"]);
    expect(api.state.approvals).toEqual([]);
    expect(store.notices["d1"]?.text).toContain("Nothing was posted");
  });

  test("pressing approve twice sends one request", async () => {
    const { api, store } = await ready();
    store.toggle("d1");
    await Promise.all([store.approve("d1"), store.approve("d1")]);
    expect(api.state.approvals.length).toBe(1);
  });

  test("bulk approval sends one request each and stops at a wrong PIN", async () => {
    const { api, store } = await ready();
    api.state.pin = "1234";
    store.toggle("d1");
    store.toggle("d2");
    const wrong = await store.approveMany(["d1", "d2"], "0000");
    expect(wrong.length).toBe(1);
    expect(store.find("d1")?.status).toBe("draft");
    const right = await store.approveMany(["d1", "d2", "d3"], "1234");
    expect(right.map((result) => result.outcome.ok)).toEqual([true, true, false]);
    expect(api.state.approvals.map((item) => item.id)).toEqual(["d1", "d1", "d2"]);
  });

  test("a lost answer is checked, never assumed", async () => {
    const { api, store } = await ready();
    store.toggle("d1");
    setTransport(async (path, init) => {
      const response = await api.transport(path, init);
      if (path.endsWith("/approve")) throw new Error("connection dropped");
      return response;
    });
    const outcome = await store.approve("d1");
    expect(outcome).toMatchObject({ ok: false, stop: true });
    expect(store.find("d1")?.status).toBe("posted");
    expect(store.canApprove("d1")).toBe(false);
    expect(store.notices["d1"]?.text).toContain("could not confirm");
  });

  test("a refresh does not lose an edit in progress", async () => {
    const { store, changeElsewhere } = await ready();
    store.startEdit("d1");
    const edit = store.editing["d1"];
    if (edit?.target !== "voucher") throw new Error("not editing");
    edit.form.narration = "My correction";
    changeElsewhere("d1");
    await store.refresh();
    expect(edit.form.narration).toBe("My correction");
    expect(store.canApprove("d1")).toBe(false);

    expect(await store.saveEdit("d1")).toBe(false);
    expect(store.notices["d1"]?.text).toContain("not saved");
    expect(store.editing["d1"]).toBeDefined();
    store.keepMine("d1");
    expect(await store.saveEdit("d1")).toBe(true);
    const saved = store.find("d1");
    expect(saved?.revision).toBe(3);
    expect(saved?.target === "voucher" && saved.after?.narration).toBe("My correction");
    expect(store.canApprove("d1")).toBe(true);
  });

  test("an invalid edit is not sent", async () => {
    const { store } = await ready();
    store.startEdit("d1");
    const edit = store.editing["d1"];
    if (edit?.target !== "voucher") throw new Error("not editing");
    edit.form.lines[0]!.debit = "5";
    expect(await store.saveEdit("d1")).toBe(false);
    expect(edit.errors[0]).toContain("differ by");
    expect(store.find("d1")?.revision).toBe(1);
  });

  test("rejecting keeps the result on screen", async () => {
    const { store } = await ready();
    expect(await store.reject("d2", "Wrong ledger")).toBe(true);
    await store.refresh();
    expect(store.find("d2")?.status).toBe("rejected");
  });

  test("history leaves out waiting entries", async () => {
    const { store } = await ready();
    await store.loadHistory({});
    expect(store.history.map((draft) => draft.id)).toEqual(["d6", "d7"]);
    expect(store.hasMoreHistory).toBe(false);
  });
});
