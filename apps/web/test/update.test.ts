import { describe, expect, test } from "bun:test";

import { setTransport } from "../src/api/client.ts";
import { addUnsaved, anyUnsaved } from "../src/lib/unsaved.ts";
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
