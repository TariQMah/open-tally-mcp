<script setup lang="ts">
import { type LogDeleteRequest, type LogEntry, type LogRetention } from "@otm/shared";
import { computed, ref, watch } from "vue";

import ConfirmDialog from "../components/ConfirmDialog.vue";
import EntryChange from "../components/EntryChange.vue";
import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import RetentionSelect from "../components/RetentionSelect.vue";
import { formatDate, formatDateTime, MODE_LABELS, OPERATION_LABELS } from "../lib/format.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useLogStore } from "../stores/log.ts";
import { useSettingsStore } from "../stores/settings.ts";

const store = useLogStore();
const settings = useSettingsStore();
const companies = useCompaniesStore();
void store.load();
void settings.load();
void companies.load();
watch(
  () => store.filters.company,
  () => void store.load(),
);

const any = { value: "", label: "All" };
const companyOptions = computed(() => [
  any,
  ...(companies.companies ?? []).map(({ name }) => ({ value: name, label: name })),
]);
const operations = [
  any,
  ...Object.entries(OPERATION_LABELS).map(([value, label]) => ({ value, label })),
];
const OUTCOMES: Record<LogEntry["outcome"], string> = {
  posted: "Saved in Tally",
  failed: "Not saved",
  unknown: "Check in Tally",
};
const outcomes = [any, ...Object.entries(OUTCOMES).map(([value, label]) => ({ value, label }))];

const opened = ref<Record<string, boolean>>({});
const before = ref("");
const asking = ref<{ body: LogDeleteRequest; text: string } | null>(null);
const deleted = ref<number | null>(null);

function askSelected(): void {
  const ids = store.selectedIds;
  asking.value = { body: { ids }, text: `Delete the ${ids.length} chosen log records?` };
}
function askOlder(): void {
  asking.value = {
    // The start of the chosen day on this computer.
    body: { before: new Date(`${before.value}T00:00:00`).toISOString() },
    text: `Delete all log records from before ${formatDate(before.value)}, in every company?`,
  };
}
function askAll(): void {
  asking.value = { body: { all: true }, text: "Delete the whole log, for every company?" };
}
async function confirm(): Promise<void> {
  const body = asking.value?.body;
  asking.value = null;
  if (body) deleted.value = await store.remove(body);
}
const keep = (days: LogRetention) => void settings.update({ logRetentionDays: days });

function title(entry: LogEntry): string {
  const side = entry.after ?? entry.before;
  const what = side && "group" in side ? "ledger" : (side?.type ?? entry.target);
  return `${OPERATION_LABELS[entry.operation]} ${what}`;
}
</script>

<template>
  <q-page class="page">
    <h1>Log</h1>
    <p>Every entry an AI app added, changed or deleted, with what it was before and after.</p>

    <form class="filters" aria-label="Filter the log" @submit.prevent>
      <q-select
        v-model="store.filters.company"
        outlined
        dense
        emit-value
        map-options
        label="Company"
        :options="companyOptions"
      />
      <q-select
        v-model="store.filters.operation"
        outlined
        dense
        emit-value
        map-options
        label="Action"
        :options="operations"
      />
      <q-select
        v-model="store.filters.outcome"
        outlined
        dense
        emit-value
        map-options
        label="Result"
        :options="outcomes"
      />
      <q-input v-model="store.filters.from" outlined dense type="date" stack-label label="From" />
      <q-input v-model="store.filters.to" outlined dense type="date" stack-label label="To" />
      <q-input v-model="store.filters.search" outlined dense clearable label="Search" />
    </form>

    <PageState :loading="!store.entries" :error="store.error" @retry="store.load()">
      <p class="muted" role="status">
        Showing {{ store.visible.length }} of {{ store.total }} records.
        <span v-if="store.hasMore">
          Filters other than Company look only at the {{ store.entries?.length }} loaded so far.
        </span>
      </p>
      <MessageBox v-if="deleted !== null" kind="success" class="q-mb-sm">
        Deleted {{ deleted }} log records. Nothing in Tally was changed.
      </MessageBox>
      <p v-if="!store.visible.length" class="muted">No records to show.</p>

      <article v-for="entry in store.visible" :key="entry.id" class="card">
        <header class="card__head">
          <q-checkbox
            :model-value="!!store.selected[entry.id]"
            :aria-label="`Choose ${title(entry)} of ${formatDateTime(entry.at)}`"
            @update:model-value="store.selected[entry.id] = $event"
          />
          <div class="card__summary">
            <h2>
              <span class="chip" :class="`chip--${entry.operation}`">{{ title(entry) }}</span>
              <span class="chip" :class="`chip--${entry.outcome}`">
                {{ OUTCOMES[entry.outcome] }}
              </span>
              <span>{{ formatDateTime(entry.at) }}</span>
            </h2>
            <div>{{ entry.message }}</div>
            <div class="muted">
              {{ entry.company }} · Asked by {{ entry.originClient }} ·
              {{ entry.approvedBy ? `Approved by ${entry.approvedBy}` : "Posted without approval" }}
              ·
              {{ MODE_LABELS[entry.mode] }}
            </div>
          </div>
          <q-btn
            outline
            no-caps
            :label="opened[entry.id] ? 'Close' : 'Details'"
            :aria-expanded="!!opened[entry.id]"
            @click="opened[entry.id] = !opened[entry.id]"
          />
        </header>
        <div v-if="opened[entry.id]" class="card__body">
          <EntryChange :operation="entry.operation" :before="entry.before" :after="entry.after" />
        </div>
      </article>

      <q-btn
        v-if="store.hasMore"
        outline
        no-caps
        label="Load more"
        :loading="store.loading"
        @click="store.load(true)"
      />

      <section class="card q-mt-lg">
        <h2>Clean up the log</h2>
        <p class="muted">Deleting log records does not change anything in Tally.</p>
        <RetentionSelect
          v-if="settings.settings"
          :model-value="settings.settings.logRetentionDays"
          :disable="settings.saving"
          @update:model-value="keep"
        />
        <MessageBox v-if="settings.error" kind="error">{{ settings.error }}</MessageBox>
        <div class="actions">
          <q-btn
            outline
            no-caps
            :label="`Delete chosen (${store.selectedIds.length})`"
            :disable="!store.selectedIds.length"
            @click="askSelected"
          />
          <q-input v-model="before" outlined dense type="date" stack-label label="Older than" />
          <q-btn outline no-caps label="Delete older" :disable="!before" @click="askOlder" />
          <q-btn
            outline
            no-caps
            color="negative"
            label="Delete all"
            :disable="!store.entries?.length"
            @click="askAll"
          />
        </div>
      </section>
    </PageState>

    <ConfirmDialog
      :open="!!asking"
      title="Delete log records?"
      confirm-label="Delete"
      danger
      @cancel="asking = null"
      @confirm="confirm"
    >
      <p>{{ asking?.text }}</p>
      <p>This cannot be undone. Nothing in Tally is changed.</p>
    </ConfirmDialog>
  </q-page>
</template>
