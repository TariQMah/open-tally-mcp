<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { useGuardedSave } from "../composables/useGuardedSave.ts";
import { useSettingsStore } from "../stores/settings.ts";
import ConfirmDialog from "./ConfirmDialog.vue";
import MessageBox from "./MessageBox.vue";

const props = defineProps<{ guard: ReturnType<typeof useGuardedSave> }>();
const store = useSettingsStore();

const pin = ref("");
const state = computed(() => props.guard.state);
watch(
  () => state.value.patch,
  () => (pin.value = ""),
);

const writes = computed(() => {
  const risk = state.value.risk;
  return !!risk && (risk.direct || risk.companies.length > 0);
});
const address = computed(() => !!state.value.risk?.address);
const title = computed(() => {
  if (writes.value) return "Turn on Direct Write?";
  return address.value ? "Change where Tally is?" : "Enter your PIN to make this change";
});
const confirmLabel = computed(() => {
  if (writes.value) return "Turn on Direct Write";
  return address.value ? "Save address" : "Make the change";
});
const ready = computed(() => !state.value.pinNeeded || /^\d{4,8}$/.test(pin.value));
</script>

<template>
  <ConfirmDialog
    :open="!!state.patch"
    :title="title"
    :confirm-label="confirmLabel"
    :danger="writes"
    :disable="!ready || store.saving"
    @cancel="guard.cancel()"
    @confirm="guard.confirm(pin)"
  >
    <template v-if="writes">
      <p>
        AI apps will add, change and <strong>delete</strong> entries in Tally at once, without
        asking you. A wrong entry goes straight into your books.
      </p>
      <p v-if="!state.risk?.direct">
        This applies to: <strong>{{ state.risk?.companies.join(", ") }}</strong>
      </p>
      <p>Every change is still recorded in the Log. Keep a recent backup of your Tally data.</p>
    </template>
    <p v-else-if="address">Entries will be read from and saved to Tally at the new address.</p>
    <p v-else>This loosens a protection, so it needs your PIN.</p>
    <q-input
      v-if="state.pinNeeded"
      v-model="pin"
      outlined
      autofocus
      type="password"
      inputmode="numeric"
      autocomplete="off"
      maxlength="8"
      label="Approval PIN"
      @keyup.enter="ready && guard.confirm(pin)"
    />
    <MessageBox v-if="store.error" kind="error" class="q-mt-sm">{{ store.error }}</MessageBox>
  </ConfirmDialog>
</template>
