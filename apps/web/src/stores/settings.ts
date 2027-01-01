import { type PinRequest, type Settings, SettingsSchema, type SettingsUpdate } from "@otm/shared";
import { defineStore } from "pinia";
import { ref } from "vue";

import { messageOf, request } from "../api/client.ts";

export const useSettingsStore = defineStore("settings", () => {
  const settings = ref<Settings | null>(null);
  const error = ref("");
  const saving = ref(false);

  async function load(): Promise<void> {
    try {
      settings.value = await request("GET", "/api/settings", SettingsSchema);
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  /** While Windows' own box is open, which can take a couple of minutes. */
  const resetting = ref(false);

  async function change(
    path: string,
    body?: unknown,
    method: "PUT" | "POST" = "PUT",
  ): Promise<boolean> {
    if (saving.value) return false;
    saving.value = true;
    try {
      settings.value = await request(method, path, SettingsSchema, body);
      error.value = "";
      return true;
    } catch (failure) {
      error.value = messageOf(failure);
      return false;
    } finally {
      saving.value = false;
    }
  }

  const update = (patch: SettingsUpdate) => change("/api/settings", patch);
  const setPin = (pin: PinRequest) => change("/api/settings/pin", pin);

  /** For a forgotten PIN. The app asks Windows who is there, and answers only after that. */
  async function resetPin(): Promise<boolean> {
    resetting.value = true;
    try {
      return await change("/api/settings/pin/reset", undefined, "POST");
    } finally {
      resetting.value = false;
    }
  }

  const resetNoticeSeen = () => change("/api/settings/pin/reset/seen", undefined, "POST");

  return { settings, error, saving, resetting, load, update, setPin, resetPin, resetNoticeSeen };
});
