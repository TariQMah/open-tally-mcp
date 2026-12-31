import {
  type LogDeleteRequest,
  LogDeleteResponseSchema,
  type LogEntry,
  LogListResponseSchema,
  type Operation,
} from "@otm/shared";
import { defineStore } from "pinia";
import { computed, reactive, ref } from "vue";

import { messageOf, query, request } from "../api/client.ts";

const PAGE = 200;

export interface LogFilters {
  company: string;
  operation: Operation | "";
  outcome: LogEntry["outcome"] | "";
  from: string;
  to: string;
  search: string;
}

/** The day, in this computer's time zone, as YYYY-MM-DD. */
export function localDay(timestamp: string): string {
  const at = new Date(timestamp);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export function matches(entry: LogEntry, filters: LogFilters): boolean {
  if (filters.operation && entry.operation !== filters.operation) return false;
  if (filters.outcome && entry.outcome !== filters.outcome) return false;
  const day = localDay(entry.at);
  if (filters.from && day < filters.from) return false;
  if (filters.to && day > filters.to) return false;
  const needle = filters.search.trim().toLowerCase();
  if (!needle) return true;
  const haystack: (string | null | undefined)[] = [
    entry.originClient,
    entry.message,
    entry.approvedBy,
    entry.company,
  ];
  for (const side of [entry.before, entry.after]) {
    if (!side) continue;
    if ("lines" in side) {
      haystack.push(side.narration, side.voucherNumber, ...side.lines.map((line) => line.ledger));
    } else haystack.push(side.name);
  }
  return haystack.some((text) => text?.toLowerCase().includes(needle));
}

export const useLogStore = defineStore("log", () => {
  const entries = ref<LogEntry[] | null>(null);
  const total = ref(0);
  const error = ref("");
  const loading = ref(false);
  const selected = ref<Record<string, boolean>>({});
  const filters = reactive<LogFilters>({
    company: "",
    operation: "",
    outcome: "",
    from: "",
    to: "",
    search: "",
  });

  async function load(more = false): Promise<void> {
    loading.value = true;
    const offset = more ? (entries.value?.length ?? 0) : 0;
    try {
      const path = `/api/log${query({ company: filters.company, limit: PAGE, offset })}`;
      const answer = await request("GET", path, LogListResponseSchema);
      entries.value = more ? [...(entries.value ?? []), ...answer.entries] : answer.entries;
      total.value = answer.total;
      if (!more) selected.value = {};
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    } finally {
      loading.value = false;
    }
  }

  const visible = computed(() => (entries.value ?? []).filter((entry) => matches(entry, filters)));
  const hasMore = computed(() => (entries.value?.length ?? 0) < total.value);
  /** Only entries the user can see on screen can be deleted as "chosen". */
  const selectedIds = computed(() =>
    visible.value.filter((entry) => selected.value[entry.id]).map((entry) => entry.id),
  );

  /** Returns how many were deleted, or `null` if it did not work. */
  async function remove(body: LogDeleteRequest): Promise<number | null> {
    if (loading.value) return null;
    try {
      const answer = await request("POST", "/api/log/delete", LogDeleteResponseSchema, body);
      await load();
      return answer.deleted;
    } catch (failure) {
      error.value = messageOf(failure);
      return null;
    }
  }

  return {
    entries,
    total,
    error,
    loading,
    filters,
    selected,
    selectedIds,
    visible,
    hasMore,
    load,
    remove,
  };
});
