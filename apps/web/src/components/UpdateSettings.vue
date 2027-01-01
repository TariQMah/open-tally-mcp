<script setup lang="ts">
/** The version, whether a newer one is waiting, and installing it. */
import { Download, RefreshCw } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";

import { useUnsavedWork } from "../composables/useEditingPing.ts";
import { usePolling } from "../composables/usePolling.ts";
import { formatDateTime } from "../lib/format.ts";
import { useUpdateStore } from "../stores/update.ts";
import AppIcon from "./AppIcon.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import MessageBox from "./MessageBox.vue";

const store = useUpdateStore();
usePolling(() => store.refresh(), 5);

const status = computed(() => store.status);
const working = computed(
  () =>
    store.busy ||
    store.restarting ||
    ["checking", "downloading", "installing"].includes(status.value?.state ?? ""),
);
const canInstall = computed(() => {
  const now = status.value;
  return !!now?.newVersion && ["available", "ready", "failed"].includes(now.state);
});
const asking = ref(false);
const unsaved = useUnsavedWork();
function install(): void {
  asking.value = false;
  void store.install();
}

// A link from Home or from "Go to" leads here.
const route = useRoute();
const card = ref<HTMLElement | null>(null);
watch(
  [() => route.query["section"], () => !!card.value],
  async ([section, shown]) => {
    if (section !== "updates" || !shown) return;
    await nextTick();
    card.value?.scrollIntoView();
    card.value?.focus({ preventScroll: true });
  },
  { immediate: true },
);
</script>

<template>
  <section v-if="status" ref="card" class="card" tabindex="-1" aria-labelledby="updates">
    <h2 id="updates">Updates</h2>
    <dl class="stand">
      <dt>This version</dt>
      <dd>{{ status.currentVersion }}</dd>
      <template v-if="status.supported">
        <dt>Last checked</dt>
        <dd>{{ status.checkedAt ? formatDateTime(status.checkedAt) : "Not yet" }}</dd>
      </template>
    </dl>

    <MessageBox :kind="status.state === 'failed' ? 'error' : 'info'" class="q-mb-sm">
      {{ status.message }}
      <div v-if="status.supported && status.newVersion">
        <a :href="status.releaseNotesUrl" target="_blank" rel="noopener noreferrer">
          What is new in version {{ status.newVersion }} (opens GitHub)
        </a>
      </div>
    </MessageBox>
    <MessageBox v-if="store.error" kind="error" class="q-mb-sm">{{ store.error }}</MessageBox>

    <template v-if="status.supported">
      <div class="actions">
        <q-btn
          v-if="canInstall"
          unelevated
          no-caps
          color="primary"
          :disable="working"
          @click="asking = true"
        >
          <AppIcon :icon="Download" /><span>Install and restart</span>
        </q-btn>
        <q-btn outline no-caps :loading="working" :disable="working" @click="store.check()">
          <AppIcon :icon="RefreshCw" /><span>Check for updates</span>
        </q-btn>
      </div>
      <q-toggle
        :model-value="status.autoUpdate"
        :disable="store.busy"
        label="Install updates by itself"
        @update:model-value="store.save({ autoUpdate: $event })"
      />
      <p class="choice__text">
        An update is installed only when nothing is being saved in Tally and nobody is filling in a
        form here.
      </p>
      <q-toggle
        :model-value="status.startAtLogin"
        :disable="store.busy"
        label="Start when I sign in to Windows"
        @update:model-value="store.save({ startAtLogin: $event })"
      />
    </template>

    <ConfirmDialog
      :open="asking"
      title="Install the update and restart?"
      :confirm-label="unsaved ? 'Lose it and restart' : 'Install and restart'"
      :danger="unsaved"
      @cancel="asking = false"
      @confirm="install"
    >
      <p>
        Open Tally MCP closes for a short while and starts again. This page then signs out: open it
        again from the Windows Start menu, or from the icon near the clock.
      </p>
      <MessageBox v-if="unsaved" kind="warning">
        You have typed something that is not saved. It will be lost. Press Cancel and save it first.
      </MessageBox>
    </ConfirmDialog>
  </section>
</template>
