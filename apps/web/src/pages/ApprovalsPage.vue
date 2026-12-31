<script setup lang="ts">
import { type DraftStatus, DraftStatusSchema } from "@otm/shared";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";

import ApproveDialog from "../components/ApproveDialog.vue";
import DraftCard from "../components/DraftCard.vue";
import DraftResult from "../components/DraftResult.vue";
import EntryChange from "../components/EntryChange.vue";
import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import { usePolling } from "../composables/usePolling.ts";
import { describeDraft, draftTitle, formatDateTime, STATUS_LABELS } from "../lib/format.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useDraftsStore } from "../stores/drafts.ts";
import { useSettingsStore } from "../stores/settings.ts";
import { useStatusStore } from "../stores/status.ts";

const store = useDraftsStore();
const settings = useSettingsStore();
const companies = useCompaniesStore();
const route = useRoute();

const tab = ref("waiting");
const company = ref("");
const historyStatus = ref<DraftStatus | "">("");
const approving = ref<string[] | null>(null);

usePolling(() => store.refresh(), 5);
void settings.load();
void companies.load();
// The count in the menu follows as soon as an entry is approved or rejected.
const status = useStatusStore();
watch(
  () => [Object.keys(store.handled).length, store.unsure.length].join(),
  () => void status.refresh(),
);

const companyOptions = computed(() => {
  const names = new Set([
    ...(companies.companies ?? []).map((item) => item.name),
    ...store.items.map((draft) => draft.company),
  ]);
  return [
    { value: "", label: "All companies" },
    ...[...names].map((n) => ({ value: n, label: n })),
  ];
});
const statusOptions = [
  { value: "", label: "All results" },
  ...DraftStatusSchema.options
    .filter((value) => value !== "draft")
    .map((value) => ({ value, label: STATUS_LABELS[value] })),
];

const inCompany = (name: string) => !company.value || company.value === name;
const unsure = computed(() => store.unsure.filter((draft) => inCompany(draft.company)));
const waiting = computed(() => store.waiting.filter((draft) => inCompany(draft.company)));
/** Only what the filter shows can be approved together. */
const selected = computed(() =>
  waiting.value.filter((draft) => store.selected[draft.id]).map((draft) => draft.id),
);
const forYou = computed(
  () => store.items.filter((d) => d.status === "draft" || d.status === "unknown").length,
);
const pinNeeded = computed(() => !!settings.settings?.approvalPinEnabled);

async function approve(id: string): Promise<void> {
  if (!settings.settings) await settings.load();
  const draft = store.find(id);
  // Deleting, and anything behind a PIN, is confirmed first.
  if (pinNeeded.value || draft?.operation === "delete") approving.value = [id];
  else await store.approve(id);
}

function loadHistory(more = false): void {
  const filter: { status?: DraftStatus; company?: string } = {};
  if (historyStatus.value) filter.status = historyStatus.value;
  if (company.value) filter.company = company.value;
  void store.loadHistory(filter, more);
}
watch([tab, company, historyStatus], () => {
  if (tab.value === "history") loadHistory();
});

// A link from an AI app names one entry: open it, or say why it cannot be.
const linkProblem = ref("");
watch(
  () => route.query["draft"],
  async (id) => {
    linkProblem.value = "";
    if (typeof id !== "string" || !id) return;
    tab.value = "waiting";
    company.value = "";
    const result = await store.openLinked(id);
    if (result === "gone") linkProblem.value = "The entry in your link no longer exists.";
    if (result === "error") linkProblem.value = "The entry in your link could not be opened.";
    if (result === "handled") {
      linkProblem.value = "The entry in your link was already handled. Its result is shown below.";
    }
    await nextTick();
    document.getElementById(`entry-${id}`)?.scrollIntoView();
  },
  { immediate: true },
);
</script>

<template>
  <q-page class="page">
    <h1>Approvals</h1>
    <div class="toolbar">
      <q-tabs v-model="tab" no-caps inline-label align="left">
        <q-tab name="waiting" :label="`Waiting (${forYou})`" />
        <q-tab name="history" label="History" />
      </q-tabs>
      <q-space />
      <q-select
        v-model="company"
        outlined
        dense
        emit-value
        map-options
        class="filter"
        label="Company"
        :options="companyOptions"
      />
      <q-select
        v-if="tab === 'history'"
        v-model="historyStatus"
        outlined
        dense
        emit-value
        map-options
        class="filter"
        label="Result"
        :options="statusOptions"
      />
    </div>

    <MessageBox v-if="linkProblem" kind="warning" class="q-mb-md">{{ linkProblem }}</MessageBox>

    <PageState
      v-if="tab === 'waiting'"
      :loading="!store.loaded"
      :error="store.error"
      @retry="store.refresh()"
    >
      <section v-if="unsure.length" aria-labelledby="unsure">
        <h2 id="unsure">Please check these in Tally</h2>
        <DraftCard v-for="draft in unsure" :key="draft.id" :draft="draft" @approve="approve" />
      </section>

      <MessageBox v-if="!waiting.length && !unsure.length" kind="success">
        Nothing is waiting for you. When an AI app prepares an entry, it appears here by itself.
      </MessageBox>
      <template v-if="waiting.length">
        <div class="bulk">
          <span>
            {{
              selected.length
                ? `${selected.length} selected`
                : "Open entries to check them. Checked entries can be approved together."
            }}
          </span>
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="done_all"
            :label="`Approve selected (${selected.length})`"
            :disable="!selected.length"
            @click="approving = selected"
          />
        </div>
        <DraftCard v-for="draft in waiting" :key="draft.id" :draft="draft" @approve="approve" />
        <p v-if="store.waitingTotal > 200" class="muted">
          Showing 200 of {{ store.waitingTotal }}. Approve or reject some to see the rest.
        </p>
      </template>
    </PageState>

    <PageState
      v-else
      :loading="store.historyLoading && !store.history.length"
      :error="store.historyError"
      @retry="loadHistory()"
    >
      <p v-if="!store.history.length" class="muted">Nothing here yet.</p>
      <article v-for="draft in store.history" :key="draft.id" class="card">
        <h3>
          <span class="chip" :class="`chip--${draft.operation}`">{{ draftTitle(draft) }}</span>
          <span class="chip" :class="`chip--${draft.status}`">{{
            STATUS_LABELS[draft.status]
          }}</span>
        </h3>
        <div>{{ describeDraft(draft) }}</div>
        <div class="muted">
          {{ draft.company }} · Asked by {{ draft.originClient }} ·
          {{ formatDateTime(draft.updatedAt) }}
        </div>
        <DraftResult :draft="draft" />
        <details>
          <summary>Show the entry</summary>
          <EntryChange :operation="draft.operation" :before="draft.before" :after="draft.after" />
        </details>
      </article>
      <q-btn
        v-if="store.hasMoreHistory"
        outline
        no-caps
        label="Show more"
        :loading="store.historyLoading"
        @click="loadHistory(true)"
      />
    </PageState>

    <ApproveDialog :ids="approving" :pin-needed="pinNeeded" @close="approving = null" />
  </q-page>
</template>
