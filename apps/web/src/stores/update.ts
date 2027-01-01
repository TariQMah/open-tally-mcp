/**
 * The program's own updates. During a restart the app goes away for a while, and comes back, maybe
 * as a newer version; the page then needs reloading.
 */
import { type UpdatePreferences, type UpdateStatus, UpdateStatusSchema } from "@otm/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { ApiFailure, messageOf, request } from "../api/client.ts";

/** How often to look for the app while it restarts. */
const LOOK_MS = 2000;
/** After this long without coming back, the user is told what to do. */
export const SLOW_MS = 2 * 60 * 1000;

export const useUpdateStore = defineStore("update", () => {
  const status = ref<UpdateStatus | null>(null);
  const error = ref("");
  /** A request of the user's is on its way. */
  const busy = ref(false);
  /** The version being left, and whether the app has stopped answering. */
  const restart = ref<{ from: string; gone: boolean; since: number } | null>(null);
  const slow = ref(false);
  /** The version the page was loaded with, and a newer one the app runs now. */
  const loadedVersion = ref("");
  const updatedTo = ref("");
  let timer: ReturnType<typeof setTimeout> | undefined;

  const restarting = computed(() => restart.value !== null);
  /** A newer version that is not yet installed. */
  const waitingVersion = computed(() => {
    const now = status.value;
    if (!now?.supported || !now.newVersion) return "";
    return now.state === "ready" || now.state === "available" ? now.newVersion : "";
  });

  function noticeVersion(version: string): void {
    if (!loadedVersion.value) loadedVersion.value = version;
    else if (version !== loadedVersion.value) updatedTo.value = version;
  }

  const ask = (method: "GET" | "POST" | "PUT", path: string, body?: unknown) =>
    request(method, path, UpdateStatusSchema, body);

  function take(next: UpdateStatus): void {
    status.value = next;
    noticeVersion(next.currentVersion);
    if (next.state === "installing") follow(next.currentVersion);
  }

  /** One look while restarting. */
  async function look(now = Date.now()): Promise<void> {
    const waiting = restart.value;
    if (!waiting) return;
    slow.value = now - waiting.since >= SLOW_MS;
    let next: UpdateStatus;
    try {
      next = await ask("GET", "/api/update");
    } catch {
      waiting.gone = true;
      return;
    }
    status.value = next;
    noticeVersion(next.currentVersion);
    // Back as another version, back as the same one, or the install never started.
    const over = next.currentVersion !== waiting.from || waiting.gone || next.state === "failed";
    if (over) {
      restart.value = null;
      slow.value = false;
      clearTimeout(timer);
    }
  }

  function follow(from: string): void {
    if (restart.value) return;
    restart.value = { from, gone: false, since: Date.now() };
    const again = () => {
      timer = setTimeout(async () => {
        await look();
        if (restart.value) again();
      }, LOOK_MS);
    };
    again();
  }

  /** Stops looking, for tests. */
  function stop(): void {
    clearTimeout(timer);
    restart.value = null;
  }

  async function refresh(): Promise<void> {
    if (restart.value) return;
    try {
      take(await ask("GET", "/api/update"));
      error.value = "";
    } catch (failure) {
      // An app without updates answers "not found": there is nothing to show then.
      if (failure instanceof ApiFailure && failure.status === 404) status.value = null;
      else error.value = messageOf(failure);
    }
  }

  async function act(work: () => Promise<UpdateStatus>): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = "";
    try {
      take(await work());
    } catch (failure) {
      error.value = messageOf(failure);
    } finally {
      busy.value = false;
    }
  }

  const check = () => act(() => ask("POST", "/api/update/check"));
  const save = (change: UpdatePreferences) => act(() => ask("PUT", "/api/update", change));

  /** "Install and restart". The reply waits for the download, if one is still needed. */
  async function install(): Promise<void> {
    const before = status.value;
    if (busy.value || !before) return;
    busy.value = true;
    error.value = "";
    try {
      take(await ask("POST", "/api/update/now"));
    } catch (failure) {
      // The app may stop before the reply leaves.
      if (failure instanceof ApiFailure && failure.status === 0) {
        follow(before.currentVersion);
      } else error.value = messageOf(failure);
    } finally {
      busy.value = false;
    }
  }

  return {
    status,
    error,
    busy,
    restarting,
    slow,
    updatedTo,
    waitingVersion,
    noticeVersion,
    refresh,
    check,
    save,
    install,
    look,
    stop,
  };
});
