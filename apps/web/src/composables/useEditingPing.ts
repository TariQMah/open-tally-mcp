/** Tells the app, once a minute, that someone is filling in a form, so that no update restarts it. */
import { UpdateStatusSchema } from "@otm/shared";
import { computed, onBeforeUnmount, watch } from "vue";

import { request } from "../api/client.ts";
import { anyUnsaved } from "../lib/unsaved.ts";
import { useDraftsStore } from "../stores/drafts.ts";

export const PING_MS = 60_000;

export function useEditingPing(): void {
  const drafts = useDraftsStore();
  // An edit of an entry is kept when the page changes, so it is asked of the store.
  const unsaved = computed(() => anyUnsaved() || Object.keys(drafts.editing).some(drafts.isDirty));
  const ping = () =>
    void request("POST", "/api/update/editing", UpdateStatusSchema).catch(() => undefined);
  let timer: ReturnType<typeof setInterval> | undefined;
  watch(
    unsaved,
    (now) => {
      clearInterval(timer);
      if (!now) return;
      ping();
      timer = setInterval(ping, PING_MS);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => clearInterval(timer));
}
