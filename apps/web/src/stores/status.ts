import { type StatusResponse, StatusResponseSchema } from "@otm/shared";
import { defineStore } from "pinia";
import { ref } from "vue";

import { messageOf, request } from "../api/client.ts";

export const useStatusStore = defineStore("status", () => {
  const status = ref<StatusResponse | null>(null);
  const error = ref("");

  async function refresh(): Promise<void> {
    try {
      status.value = await request("GET", "/api/status", StatusResponseSchema);
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  return { status, error, refresh };
});
