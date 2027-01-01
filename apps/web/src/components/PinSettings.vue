<script setup lang="ts">
import { computed, ref } from "vue";

import { useUnsaved } from "../lib/unsaved.ts";
import { formatDateTime } from "../lib/format.ts";
import { useSettingsStore } from "../stores/settings.ts";
import { useStatusStore } from "../stores/status.ts";
import ConfirmDialog from "./ConfirmDialog.vue";
import MessageBox from "./MessageBox.vue";

const store = useSettingsStore();
const enabled = computed(() => !!store.settings?.approvalPinEnabled);

const current = ref("");
const next = ref("");
const again = ref("");
const done = ref("");
useUnsaved(() => !!(current.value || next.value || again.value));
const valid = /^\d{4,8}$/;

const status = useStatusStore();
const lastReset = computed(() => status.status?.pinReset ?? null);
const askingToReset = ref(false);

async function reset(): Promise<void> {
  askingToReset.value = false;
  done.value = "";
  if (!(await store.resetPin())) return;
  current.value = "";
  next.value = "";
  again.value = "";
  done.value = "The PIN was removed. Set a new one above.";
  await status.refresh();
}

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
        <q-btn
          v-if="enabled"
          flat
          no-caps
          label="Forgot the PIN?"
          :loading="store.resetting"
          :disable="store.saving"
          @click="askingToReset = true"
        />
      </div>
    </form>
    <MessageBox v-if="store.resetting" kind="info">
      <strong>Answer the boxes on the computer where Open Tally MCP runs.</strong> Choose Yes, then
      confirm with Windows. They close by themselves after 2 minutes.
    </MessageBox>
    <MessageBox v-if="done" kind="success">{{ done }}</MessageBox>
    <p v-if="lastReset" class="muted">
      A forgotten PIN was last reset on {{ formatDateTime(lastReset.at) }}.
    </p>

    <ConfirmDialog
      :open="askingToReset"
      title="Forgot the PIN?"
      confirm-label="Ask Windows"
      @cancel="askingToReset = false"
      @confirm="reset"
    >
      <p>
        A box on this computer first asks whether to reset the PIN: choose Yes. Windows then asks
        for your Windows Hello or your Windows password, to make sure it is you. The password is
        checked by Windows. Open Tally MCP does not save it or send it anywhere.
      </p>
      <p>
        The PIN is then removed, and you can set a new one. If AI apps may write directly (Direct
        Write), that is changed back to Write after Approval. Nothing is approved or changed in
        Tally.
      </p>
    </ConfirmDialog>
  </div>
</template>
