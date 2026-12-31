<script setup lang="ts">
import { formatMoney, VoucherTypeSchema } from "@otm/shared";
import { computed } from "vue";

import { BILL_TYPE_LABELS, TRANSACTION_TYPE_LABELS, VOUCHER_TYPE_LABELS } from "../lib/format.ts";
import { amountError, blankLine, totals, type VoucherForm } from "../lib/voucherForm.ts";
import DateField from "./DateField.vue";
import MasterPicker from "./MasterPicker.vue";

// The form object belongs to the store and is edited in place, so a refresh cannot lose it.
const props = defineProps<{ form: VoucherForm; company: string; fixedType?: boolean }>();

const sum = computed(() => totals(props.form));
const types = VoucherTypeSchema.options.map((value) => ({
  value,
  label: VOUCHER_TYPE_LABELS[value],
}));
const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const billTypes = options(BILL_TYPE_LABELS);
const transactionTypes = options(TRANSACTION_TYPE_LABELS);

function typed(line: VoucherForm["lines"][number], side: "debit" | "credit", value: unknown) {
  line[side] = String(value ?? "");
  if (line[side]) line[side === "debit" ? "credit" : "debit"] = "";
}
const rule = (text: string) => amountError(text) ?? true;
</script>

<template>
  <div class="editor">
    <div class="fields">
      <!-- eslint-disable vue/no-mutating-props -->
      <div v-if="fixedType" class="fixed-field">
        <span>Type (cannot be changed)</span>
        {{ VOUCHER_TYPE_LABELS[form.type] }}
      </div>
      <q-select
        v-else
        v-model="form.type"
        outlined
        dense
        emit-value
        map-options
        :options="types"
        label="Type"
      />
      <DateField v-model="form.date" label="Date" />
      <q-input v-model="form.voucherNumber" outlined dense label="Voucher number (optional)" />
      <q-input v-model="form.reference" outlined dense label="Reference (optional)" />
    </div>

    <fieldset v-for="(line, index) in form.lines" :key="line.key" class="line">
      <legend>Line {{ index + 1 }}</legend>
      <div class="line__main">
        <MasterPicker v-model="line.ledger" kind="ledger" :company="company" label="Ledger name" />
        <q-input
          :model-value="line.debit"
          outlined
          dense
          inputmode="decimal"
          label="Debit (₹)"
          input-class="text-right"
          :rules="[rule]"
          hide-bottom-space
          @update:model-value="typed(line, 'debit', $event)"
        />
        <q-input
          :model-value="line.credit"
          outlined
          dense
          inputmode="decimal"
          label="Credit (₹)"
          input-class="text-right"
          :rules="[rule]"
          hide-bottom-space
          @update:model-value="typed(line, 'credit', $event)"
        />
        <q-btn
          flat
          round
          dense
          icon="delete"
          :disable="form.lines.length <= 2"
          :aria-label="`Remove line ${index + 1}`"
          @click="form.lines.splice(index, 1)"
        />
      </div>

      <div v-if="line.bank" class="fields q-mt-sm">
        <q-select
          v-model="line.bank.transactionType"
          outlined
          dense
          emit-value
          map-options
          :options="transactionTypes"
          label="Paid by"
        />
        <q-input v-model="line.bank.instrumentNumber" outlined dense label="Cheque or UTR number" />
        <DateField v-model="line.bank.instrumentDate" label="Cheque or transfer date" />
        <q-input v-model="line.bank.bankName" outlined dense label="Bank name" />
      </div>

      <div v-for="(bill, n) in line.bills" :key="n" class="bill q-mt-sm">
        <q-select
          v-model="bill.type"
          outlined
          dense
          emit-value
          map-options
          :options="billTypes"
          label="Bill type"
        />
        <q-input v-model="bill.name" outlined dense label="Bill number or name" />
        <DateField v-model="bill.dueDate" label="Due date" />
        <q-input
          v-model="bill.amount"
          outlined
          dense
          inputmode="decimal"
          label="Bill amount (₹)"
          input-class="text-right"
          :rules="[rule]"
          hide-bottom-space
        />
        <q-btn
          flat
          round
          dense
          icon="close"
          :aria-label="`Remove bill ${n + 1} of line ${index + 1}`"
          @click="line.bills.splice(n, 1)"
        />
      </div>

      <div class="q-mt-xs">
        <q-btn
          flat
          dense
          no-caps
          icon="add"
          label="Add bill"
          @click="line.bills.push({ type: 'against', name: '', dueDate: '', amount: '' })"
        />
        <q-btn
          v-if="!line.bank"
          flat
          dense
          no-caps
          icon="add"
          label="Add bank details"
          @click="
            line.bank = {
              transactionType: 'neft',
              instrumentNumber: '',
              instrumentDate: '',
              bankName: '',
            }
          "
        />
        <q-btn v-else flat dense no-caps label="Remove bank details" @click="line.bank = null" />
      </div>
    </fieldset>

    <q-btn outline no-caps icon="add" label="Add line" @click="form.lines.push(blankLine())" />

    <p class="totals" :class="sum.short ? 'totals--off' : 'totals--ok'" role="status">
      Debit ₹{{ formatMoney(sum.debitPaise) }} · Credit ₹{{ formatMoney(sum.creditPaise) }} ·
      <strong v-if="sum.short">
        Difference ₹{{ formatMoney(sum.differencePaise) }}: {{ sum.short }} side is short
      </strong>
      <strong v-else>Balanced</strong>
    </p>

    <q-input v-model="form.narration" outlined autogrow label="Narration (optional)" />
  </div>
</template>
