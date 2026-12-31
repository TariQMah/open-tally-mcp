/**
 * An AI app links to /approvals?draft=<id>. If the browser is not signed in, the app opens the
 * page again in a new tab without that address, so it is remembered for a while.
 */
const KEY = "linked-draft";
const KEEP_MS = 30 * 60 * 1000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function rememberDraft(id: string, store: Store, now = Date.now()): void {
  store.setItem(KEY, JSON.stringify({ id, at: now }));
}

/** The remembered draft, once. */
export function takeDraft(store: Store, now = Date.now()): string | null {
  const saved = store.getItem(KEY);
  if (saved === null) return null;
  store.removeItem(KEY);
  const found = /^\{"id":"([A-Za-z0-9_-]{1,100})","at":(\d+)\}$/.exec(saved);
  return found?.[1] && now - Number(found[2]) < KEEP_MS ? found[1] : null;
}
