/** AI apps found on this computer, and connecting, disconnecting and testing them. */
import {
  ConnectActionResponseSchema,
  type ConnectClient,
  ConnectClientsResponseSchema,
  ConnectTestResponseSchema,
} from "@otm/shared";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { messageOf, request } from "../api/client.ts";

export interface Outcome {
  kind: "success" | "warning" | "error";
  text: string;
  /** Where the settings file was copied to before it was changed. */
  backupPath?: string | null;
}

export type Doing = "connect" | "disconnect" | "test";

export const useConnectStore = defineStore("connect", () => {
  const clients = ref<ConnectClient[] | null>(null);
  const error = ref("");
  /** By app: what is being done now, and how the last thing went. */
  const doing = ref<Record<string, Doing>>({});
  const outcomes = ref<Record<string, Outcome>>({});
  let changes = 0;

  const address = (id: string) => `/api/connect/${encodeURIComponent(id)}`;

  async function load(): Promise<void> {
    const before = changes;
    try {
      const answer = await request("GET", "/api/connect", ConnectClientsResponseSchema);
      // An answer asked for before a change finished would undo what is on screen.
      if (before === changes) clients.value = answer.clients;
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  async function run(id: string, what: Doing, work: () => Promise<Outcome>): Promise<void> {
    if (doing.value[id]) return;
    doing.value[id] = what;
    delete outcomes.value[id];
    try {
      outcomes.value[id] = await work();
    } catch (failure) {
      outcomes.value[id] = { kind: "error", text: messageOf(failure) };
    } finally {
      delete doing.value[id];
    }
  }

  async function change(method: "POST" | "DELETE", id: string): Promise<Outcome> {
    const answer = await request(method, address(id), ConnectActionResponseSchema);
    changes++;
    clients.value =
      clients.value?.map((client) => (client.id === id ? answer.client : client)) ?? null;
    return { kind: "success", text: answer.message, backupPath: answer.backupPath };
  }

  const connect = (id: string) => run(id, "connect", () => change("POST", id));
  const disconnect = (id: string) => run(id, "disconnect", () => change("DELETE", id));
  const test = (id: string) =>
    run(id, "test", async () => {
      const path = `${address(id)}/test`;
      const answer = await request("POST", path, ConnectTestResponseSchema);
      return { kind: answer.ok ? "success" : "warning", text: answer.message };
    });

  const found = computed(() => (clients.value ?? []).filter((client) => client.installed));
  const others = computed(() => (clients.value ?? []).filter((client) => !client.installed));

  return { clients, found, others, error, doing, outcomes, load, connect, disconnect, test };
});
