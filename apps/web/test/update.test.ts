import { describe, expect, test } from "bun:test";

import { setTransport } from "../src/api/client.ts";
import { useUnsavedWork } from "../src/composables/useEditingPing.ts";
import { addUnsaved, anyUnsaved } from "../src/lib/unsaved.ts";
import { useDraftsStore } from "../src/stores/drafts.ts";
import { useSessionStore } from "../src/stores/session.ts";
import { SLOW_MS, useUpdateStore } from "../src/stores/update.ts";
import { demoUpdate } from "../mock/api.ts";
import { freshApp } from "./setup.ts";

describe("updates", () => {
  test("waits while the app restarts, and notices the new version", async () => {
    const api = freshApp();
    api.state.update = demoUpdate("ready");
    const store = useUpdateStore();
    await store.refresh();
    expect(store.waitingVersion).toBe("0.0.2");
    await store.install();
    expect(store.restarting).toBe(true);
    await store.look();
    await store.look();
    expect(store.restarting).toBe(true);
    await store.look();
    expect(store.restarting).toBe(false);
    expect(store.updatedTo).toBe("0.0.2");
    expect(store.waitingVersion).toBe("");
  });

  test("the sign-in ends with the restart, and the next one tells of the new version", async () => {
    const kept = new Map<string, string>();
    const before = globalThis.localStorage;
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
    try {
      const api = freshApp();
      api.state.update = demoUpdate("ready");
      const session = useSessionStore();
      await session.start(null);
      const store = useUpdateStore();
      await store.refresh();
      await store.install();
      // The new version has started: this sign-in is no longer known.
      api.state.down = 0;
      api.state.signedIn = false;
      await store.look();
      expect(store.restarting).toBe(false);
      expect(store.endedByUpdate).toBe(true);
      expect(session.state).toBe("signedOut");

      // Opened again from the Start menu, as a new page.
      const next = freshApp();
      next.state.update = { ...demoUpdate("up_to_date"), currentVersion: "0.0.2" };
      const fresh = useUpdateStore();
      await fresh.refresh();
      expect(fresh.updatedTo).toBe("0.0.2");
      expect(fresh.reloadNeeded).toBe(false);

      // And not again once it has been seen.
      freshApp().state.update = next.state.update;
      const later = useUpdateStore();
      await later.refresh();
      expect(later.updatedTo).toBe("");
    } finally {
      Object.defineProperty(globalThis, "localStorage", { value: before, configurable: true });
    }
  });

  test("a restart the user starts warns of anything typed and not saved", async () => {
    freshApp();
    const drafts = useDraftsStore();
    await drafts.refresh();
    const unsaved = useUnsavedWork();
    expect(unsaved.value).toBe(false);
    let typed = "";
    const remove = addUnsaved(() => !!typed);
    typed = "abc";
    expect(useUnsavedWork().value).toBe(true);
    remove();
    const id = drafts.waiting[0]!.id;
    drafts.startEdit(id);
    expect(useUnsavedWork().value).toBe(false);
    const edit = drafts.editing[id]!;
    if (edit.target === "voucher") edit.form.narration = "Typed and not saved";
    expect(useUnsavedWork().value).toBe(true);
  });

  test("an app that stops before answering is waited for", async () => {
    const api = freshApp();
    api.state.update = demoUpdate("ready");
    const store = useUpdateStore();
    await store.refresh();
    setTransport(() => Promise.reject(new TypeError("gone")));
    await store.install();
    expect(store.restarting).toBe(true);
    await store.look(Date.now() + SLOW_MS);
    expect(store.slow).toBe(true);
    // Back, still the old version.
    setTransport(api.transport);
    await store.look();
    expect(store.restarting).toBe(false);
    expect(store.updatedTo).toBe("");
  });

  test("shows why an install is not possible now", async () => {
    const api = freshApp();
    api.state.update = demoUpdate("ready");
    const store = useUpdateStore();
    await store.refresh();
    const message = "A change is being sent to Tally. Try again when it has finished.";
    setTransport(() => Promise.resolve(Response.json({ error: { message } }, { status: 409 })));
    await store.install();
    expect(store.error).toBe(message);
    expect(store.restarting).toBe(false);
  });

  test("shows nothing for an app without updates", async () => {
    freshApp();
    setTransport(() =>
      Promise.resolve(Response.json({ error: { message: "Not found." } }, { status: 404 })),
    );
    const store = useUpdateStore();
    await store.refresh();
    expect(store.status).toBeNull();
    expect(store.error).toBe("");
  });

  test("a form with something typed holds the update back", () => {
    let typed = "";
    const remove = addUnsaved(() => !!typed);
    expect(anyUnsaved()).toBe(false);
    typed = "abc";
    expect(anyUnsaved()).toBe(true);
    remove();
    expect(anyUnsaved()).toBe(false);
  });
});
