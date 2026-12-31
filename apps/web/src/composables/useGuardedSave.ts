import type { SettingsUpdate } from "@otm/shared";
import { reactive } from "vue";

import { type Risk, riskOf } from "../lib/guard.ts";
import { useSettingsStore } from "../stores/settings.ts";

/** Saves a settings change, asking first when it is risky or needs the PIN. */
export function useGuardedSave(saved: () => unknown) {
  const store = useSettingsStore();
  const state = reactive({
    patch: null as SettingsUpdate | null,
    risk: null as Risk | null,
    pinNeeded: false,
  });

  function cancel(): void {
    state.patch = null;
    state.risk = null;
    store.error = "";
  }

  async function apply(patch: SettingsUpdate): Promise<void> {
    const before = store.settings;
    if (!before) return;
    const risk = riskOf(before, patch);
    const writes = risk.direct || risk.companies.length > 0;
    const pinNeeded = before.approvalPinEnabled && (writes || risk.address);
    if (writes || pinNeeded) {
      store.error = "";
      Object.assign(state, { patch, risk, pinNeeded });
    } else if (await store.update(patch)) await saved();
  }

  /** The dialog stays open, showing why, if the change is refused. */
  async function confirm(pin: string): Promise<void> {
    if (!state.patch) return;
    const patch = state.pinNeeded ? { ...state.patch, pin } : state.patch;
    if (await store.update(patch)) {
      cancel();
      await saved();
    }
  }

  return { state, apply, confirm, cancel };
}
