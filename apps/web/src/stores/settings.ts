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

  async function change(path: string, body: unknown): Promise<boolean> {
    if (saving.value) return false;
    saving.value = true;
    try {
      settings.value = await request("PUT", path, SettingsSchema, body);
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

  return { settings, error, saving, load, update, setPin };
});
