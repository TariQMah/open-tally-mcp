<script setup lang="ts">
import { computed, ref } from "vue";

import { useUnsaved } from "../lib/unsaved.ts";
import { useSettingsStore } from "../stores/settings.ts";
import MessageBox from "./MessageBox.vue";

const store = useSettingsStore();
const enabled = computed(() => !!store.settings?.approvalPinEnabled);

const current = ref("");
const next = ref("");
const again = ref("");
const done = ref("");
useUnsaved(() => !!(current.value || next.value || again.value));
const valid = /^\d{4,8}$/;

const canSave = computed(
  () =>
    valid.test(next.value) &&
    next.value === again.value &&
    (!enabled.value || valid.test(current.value)),
);

async function save(newPin: string | null): Promise<void> {
  done.value = "";
  const message =
    newPin === null ? "The PIN was removed." : enabled.value ? "PIN changed." : "PIN set.";
  const ok = await store.setPin(enabled.value ? { currentPin: current.value, newPin } : { newPin });
  current.value = "";
  if (!ok) return;
  next.value = "";
  again.value = "";
  done.value = message;
}
</script>

<template>
  <div>
    <p>
      {{ enabled ? "A PIN is set." : "No PIN is set." }} With a PIN, nobody can approve an entry
      without typing it.
    </p>
    <form class="pin" data-accept @submit.prevent="canSave && save(next)">
      <q-input
        v-if="enabled"
        v-model="current"
        outlined
        dense
        type="password"
        inputmode="numeric"
        autocomplete="off"
        maxlength="8"
        label="Current PIN"
      />
      <q-input
        v-model="next"
        outlined
        dense
        type="password"
        inputmode="numeric"
        autocomplete="new-password"
        maxlength="8"
        label="New PIN (4 to 8 digits)"
      />
      <q-input
        v-model="again"
        outlined
        dense
        type="password"
        inputmode="numeric"
        autocomplete="new-password"
        maxlength="8"
        label="New PIN again"
        :error="!!again && again !== next"
        error-message="The two PINs are not the same."
      />
      <div class="actions">
        <q-btn
          unelevated
          no-caps
          type="submit"
          color="primary"
          :label="enabled ? 'Change PIN' : 'Set PIN'"
          :disable="!canSave"
          :loading="store.saving"
        />
        <q-btn
          v-if="enabled"
          outline
          no-caps
          label="Remove PIN"
          :disable="!valid.test(current)"
          @click="save(null)"
        />
      </div>
    </form>
    <MessageBox v-if="done" kind="success">{{ done }}</MessageBox>
  </div>
</template>
