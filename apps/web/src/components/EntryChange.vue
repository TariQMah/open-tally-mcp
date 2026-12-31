<script setup lang="ts">
/** What an entry adds, changes or removes. Used for waiting entries and for the log. */
import type { Ledger, Operation, Voucher } from "@otm/shared";
import { computed } from "vue";

import { diffLedger, diffVoucher } from "../lib/diff.ts";
import LedgerView from "./LedgerView.vue";
import VoucherView from "./VoucherView.vue";

const props = defineProps<{
  operation: Operation;
  before: Voucher | Ledger | null;
  after: Voucher | Ledger | null;
}>();

const vouchers = computed(() => {
  const before = props.before && "lines" in props.before ? props.before : null;
  const after = props.after && "lines" in props.after ? props.after : null;
  return { before, after, diff: before && after ? diffVoucher(before, after) : null };
});
const ledgers = computed(() => {
  const before = props.before && "group" in props.before ? props.before : null;
  const after = props.after && "group" in props.after ? props.after : null;
  return { before, after, changed: before && after ? diffLedger(before, after) : [] };
});

const headings = computed(() => ({
  before: props.operation === "delete" ? "This will be deleted from Tally" : "Before",
  after: props.operation === "create" ? "New entry" : "After",
}));
</script>

<template>
  <div class="change" :class="{ 'change--two': before && after }">
    <section v-if="before" class="change__side">
      <h4>{{ headings.before }}</h4>
      <VoucherView
        v-if="vouchers.before"
        :voucher="vouchers.before"
        :caption="headings.before"
        :changed="vouchers.diff?.header"
        :marks="vouchers.diff?.before"
      />
      <LedgerView v-else-if="ledgers.before" :ledger="ledgers.before" :changed="ledgers.changed" />
    </section>
    <section v-if="after" class="change__side">
      <h4 :class="{ 'sr-only': !before }">{{ headings.after }}</h4>
      <VoucherView
        v-if="vouchers.after"
        :voucher="vouchers.after"
        :caption="headings.after"
        :changed="vouchers.diff?.header"
        :marks="vouchers.diff?.after"
      />
      <LedgerView v-else-if="ledgers.after" :ledger="ledgers.after" :changed="ledgers.changed" />
    </section>
  </div>
</template>
