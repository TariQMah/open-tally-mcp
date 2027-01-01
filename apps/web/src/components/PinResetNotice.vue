<script setup lang="ts">
/** Shown on every page after a PIN reset, until read, so that an unexpected one is seen. */
import { computed } from "vue";

import { formatDateTime } from "../lib/format.ts";
import { useSettingsStore } from "../stores/settings.ts";
import { useStatusStore } from "../stores/status.ts";
import MessageBox from "./MessageBox.vue";

const status = useStatusStore();
const settings = useSettingsStore();
const reset = computed(() => {
  const last = status.status?.pinReset;
  return last && !last.seen ? last : null;
});

async function seen(): Promise<void> {
  if (await settings.resetNoticeSeen()) await status.refresh();
}
</script>

<template>
  <div v-if="reset" class="page banner">
    <MessageBox kind="warning">
      <strong>The approval PIN was reset on {{ formatDateTime(reset.at) }}.</strong>
      Windows confirmed the user of this computer.
      <template v-if="reset.directWriteTurnedOff">
        Direct Write was changed back to Write after Approval.
      </template>
      If you did not do this, look at the Log, change your Windows password and set a new PIN.
      <div><q-btn outline no-caps label="OK, I have seen this" @click="seen" /></div>
    </MessageBox>
  </div>
</template>
