import { DraftListResponseSchema, type StatusResponse, StatusResponseSchema } from "@otm/shared";
import { defineStore } from "pinia";
import { ref } from "vue";

import { messageOf, request } from "../api/client.ts";

export const useStatusStore = defineStore("status", () => {
  const status = ref<StatusResponse | null>(null);
  const error = ref("");

  /** Entries whose result is not known. They need the user too. */
  const needsCheck = ref(0);

  async function refresh(): Promise<void> {
    try {
      const [now, unsure] = await Promise.all([
        request("GET", "/api/status", StatusResponseSchema),
        request("GET", "/api/drafts?status=unknown&limit=1", DraftListResponseSchema),
      ]);
      status.value = now;
      needsCheck.value = unsure.total;
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  return { status, needsCheck, error, refresh };
});
