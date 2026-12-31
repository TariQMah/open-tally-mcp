<script setup lang="ts">
import { checkBalance, type Draft, formatMoney } from "@otm/shared";
import { computed, nextTick, ref, watch } from "vue";

import { draftTitle, formatDate, formatDateTime, notInTally, statusLabel } from "../lib/format.ts";
import { hasErrors, useDraftsStore } from "../stores/drafts.ts";
import DraftResult from "./DraftResult.vue";
import EntryChange from "./EntryChange.vue";
import LedgerEditor from "./LedgerEditor.vue";
import MessageBox from "./MessageBox.vue";
import VoucherEditor from "./VoucherEditor.vue";

const props = defineProps<{ draft: Draft }>();
defineEmits<{ approve: [id: string] }>();
const store = useDraftsStore();

const id = computed(() => props.draft.id);
const isOpen = computed(() => !!store.open[id.value]);
const edit = computed(() => store.editing[id.value]);
const busy = computed(() => !!store.busy[id.value]);
const notice = computed(() => store.notices[id.value]);
const changed = computed(() => store.changedSinceSeen(id.value));
const waiting = computed(() => props.draft.status === "draft");

const rejecting = ref(false);
const reason = ref("");
watch(waiting, (now) => {
  if (!now) rejecting.value = false;
});

const root = ref<HTMLElement | null>(null);
const focusOn = async (selector: string) => {
  await nextTick();
  root.value?.querySelector<HTMLElement>(selector)?.focus();
};
watch(
  () => !!edit.value,
  (editing) => {
    void focusOn(editing ? ".editor input, .fields input" : "[data-approve]");
  },
);
watch(
  () => props.draft.status,
  () => {
    // Only if the focus was lost with the button that had it.
    if (store.handled[id.value] && document.activeElement === document.body) void focusOn("h3");
  },
);
watch(rejecting, (now) => {
  if (!now) void focusOn("[data-reject]");
});

const voucher = computed(() => {
  if (props.draft.target !== "voucher") return null;
  return props.draft.after ?? props.draft.before;
});
const summary = computed(() => {
  if (voucher.value) {
    return {
      date: formatDate(voucher.value.date),
      text: voucher.value.lines.map((line) => line.ledger).join(", "),
      amount: `₹${formatMoney(checkBalance(voucher.value.lines).debitPaise)}`,
    };
  }
  const ledger = props.draft.target === "ledger" ? (props.draft.after ?? props.draft.before) : null;
  return { date: "", text: ledger?.name ?? "", amount: "" };
});

async function reject(): Promise<void> {
  if (await store.reject(id.value, reason.value)) {
    rejecting.value = false;
    reason.value = "";
  }
}
</script>

<template>
  <article
    :id="`entry-${draft.id}`"
    ref="root"
    class="card"
    :class="{ 'card--delete': draft.operation === 'delete' }"
    :aria-label="`${draftTitle(draft)} ${summary.text}`"
  >
    <header class="card__head">
      <q-checkbox
        v-if="waiting"
        :model-value="!!store.selected[draft.id]"
        :disable="!store.canApprove(draft.id)"
        :aria-label="`Select ${draftTitle(draft)} ${summary.amount} for approval together`"
        @update:model-value="store.selected[draft.id] = $event"
      >
        <q-tooltip v-if="!store.canApprove(draft.id)">Open and check the entry first</q-tooltip>
      </q-checkbox>
      <div class="card__summary">
        <h3 tabindex="-1">
          <span class="chip" :class="`chip--${draft.operation}`">{{ draftTitle(draft) }}</span>
          <span v-if="summary.amount" class="card__amount">{{ summary.amount }}</span>
          <span v-if="summary.date">{{ summary.date }}</span>
          <span v-if="!waiting" class="chip" :class="`chip--${draft.status}`">
            {{ statusLabel(draft) }}
          </span>
        </h3>
        <div class="card__ledgers">{{ summary.text }}</div>
        <div class="muted">
          {{ draft.company }} · Asked by {{ draft.originClient }} ·
          {{ formatDateTime(draft.createdAt) }}
        </div>
      </div>
      <q-btn
        outline
        no-caps
        :icon="isOpen ? 'expand_less' : 'expand_more'"
        :label="isOpen ? 'Close' : waiting ? 'Open to check' : 'Details'"
        :aria-expanded="isOpen"
        :disable="!!edit"
        @click="store.toggle(draft.id)"
      />
    </header>

    <DraftResult :draft="draft" />
    <MessageBox v-if="notice" :kind="notice.kind" class="q-mt-sm">{{ notice.text }}</MessageBox>

    <div v-if="isOpen" class="card__body">
      <MessageBox
        v-for="(message, index) in draft.validationMessages"
        :key="index"
        :kind="message.level === 'error' ? 'error' : 'warning'"
        class="q-mb-sm"
      >
        {{ message.message }}
      </MessageBox>

      <template v-if="edit">
        <MessageBox v-if="edit.revision !== draft.revision" kind="warning" class="q-mb-md">
          Someone else changed this entry while you were editing. This is the new version:
          <EntryChange :operation="draft.operation" :before="draft.before" :after="draft.after" />
          <div class="actions">
            <q-btn
              outline
              no-caps
              label="Use the new version"
              @click="store.cancelEdit(draft.id)"
            />
            <q-btn
              v-if="waiting"
              outline
              no-caps
              label="Keep my changes"
              @click="store.keepMine(draft.id)"
            />
          </div>
        </MessageBox>
        <h4>Edit the entry</h4>
        <VoucherEditor
          v-if="edit.target === 'voucher'"
          :form="edit.form"
          :company="draft.company"
          :fixed-type="draft.operation === 'alter'"
        />
        <LedgerEditor v-else :form="edit.form" :company="draft.company" />
        <MessageBox v-if="edit.errors.length" kind="error" class="q-mt-md">
          <ul class="plain">
            <li v-for="error in edit.errors" :key="error">{{ error }}</li>
          </ul>
        </MessageBox>
        <div class="actions">
          <q-btn
            unelevated
            no-caps
            color="primary"
            label="Save changes"
            :loading="busy"
            :disable="edit.revision !== draft.revision || !waiting"
            @click="store.saveEdit(draft.id)"
          />
          <q-btn flat no-caps label="Discard my changes" @click="store.cancelEdit(draft.id)" />
        </div>
        <p class="muted">Saving does not post anything. You still approve it afterwards.</p>
      </template>

      <template v-else>
        <MessageBox v-if="changed && waiting" kind="warning" class="q-mb-md">
          This entry has changed since you opened it. Check the version below.
          <div>
            <q-btn outline no-caps label="I have checked it" @click="store.markSeen(draft.id)" />
          </div>
        </MessageBox>
        <EntryChange :operation="draft.operation" :before="draft.before" :after="draft.after" />

        <template v-if="waiting">
          <form v-if="rejecting" class="reject" @submit.prevent="reject">
            <q-input
              v-model="reason"
              outlined
              dense
              autofocus
              maxlength="500"
              label="Reason for rejecting (optional)"
            />
            <q-btn
              unelevated
              no-caps
              type="submit"
              color="negative"
              label="Reject entry"
              :loading="busy"
            />
            <q-btn flat no-caps label="Keep it" @click="rejecting = false" />
          </form>
          <div v-else class="actions">
            <q-btn
              data-approve
              unelevated
              no-caps
              :color="draft.operation === 'delete' ? 'negative' : 'primary'"
              :label="draft.operation === 'delete' ? 'Approve deletion' : 'Approve'"
              icon="check"
              :loading="busy"
              :disable="!store.canApprove(draft.id)"
              @click="$emit('approve', draft.id)"
            />
            <q-btn
              v-if="draft.after"
              outline
              no-caps
              label="Edit"
              icon="edit"
              :disable="busy"
              @click="store.startEdit(draft.id)"
            />
            <q-btn
              outline
              no-caps
              data-reject
              label="Reject"
              icon="close"
              :disable="busy"
              @click="rejecting = true"
            />
          </div>
          <p v-if="hasErrors(draft)" class="muted">
            Fix the problems above before approving.
            {{ draft.after ? "Use Edit, or reject it." : "Reject it and ask again." }}
          </p>
        </template>

        <template v-else-if="draft.status === 'unknown'">
          <div class="actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="fact_check"
              :label="notInTally(draft) ? 'Approve again' : 'Check Tally and finish'"
              :loading="busy"
              :disable="!store.canFinish(draft.id)"
              @click="$emit('approve', draft.id)"
            />
            <q-btn
              outline
              no-caps
              :label="notInTally(draft) ? 'Reject' : 'Give up on this entry'"
              :disable="busy"
              @click="store.reject(draft.id, '')"
            />
          </div>
          <p class="muted q-mt-sm">
            Tally is checked again first, so the entry is never saved twice.
          </p>
        </template>
      </template>
    </div>

    <div v-if="store.handled[draft.id]" class="actions">
      <q-btn flat no-caps label="Remove from this list" @click="store.dismiss(draft.id)" />
    </div>
  </article>
</template>
