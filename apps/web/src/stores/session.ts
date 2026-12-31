import { SessionResponseSchema } from "@otm/shared";
import { defineStore } from "pinia";
import { ref } from "vue";

import { ApiFailure, messageOf, onSignedOut, request } from "../api/client.ts";

export type SessionState = "checking" | "signedIn" | "signedOut" | "unreachable";

export const useSessionStore = defineStore("session", () => {
  const state = ref<SessionState>("checking");
  const problem = ref("");

  onSignedOut(() => {
    state.value = "signedOut";
  });

  /** `code` is the one-time code from the address, if there was one. */
  async function start(code: string | null): Promise<void> {
    state.value = "checking";
    problem.value = "";
    if (code !== null) {
      try {
        const answer = await request("POST", "/api/session", SessionResponseSchema, { code });
        if (answer.signedIn) {
          state.value = "signedIn";
          return;
        }
      } catch (error) {
        // The code may be used already while the earlier sign-in still works, so ask below.
        problem.value = messageOf(error);
      }
    }
    try {
      const answer = await request("GET", "/api/session", SessionResponseSchema);
      state.value = answer.signedIn ? "signedIn" : "signedOut";
    } catch (error) {
      const refused = error instanceof ApiFailure && error.status === 401;
      state.value = refused ? "signedOut" : "unreachable";
      problem.value = messageOf(error);
    }
  }

  return { state, problem, start };
});
