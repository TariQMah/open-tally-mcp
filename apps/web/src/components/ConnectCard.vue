<script setup lang="ts">
/** One AI app found on this computer. */
import type { ConnectClient } from "@otm/shared";
import { Link2, PlugZap, Unlink, Wrench } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";

import { useConnectStore } from "../stores/connect.ts";
import AppIcon from "./AppIcon.vue";
import MessageBox from "./MessageBox.vue";
import SetupSteps from "./SetupSteps.vue";

const props = defineProps<{ client: ConnectClient }>();
const emit = defineEmits<{ disconnect: [client: ConnectClient] }>();
const store = useConnectStore();

const doing = computed(() => store.doing[props.client.id]);
const outcome = computed(() => store.outcomes[props.client.id]);
const state = computed(() => {
  const client = props.client;
  if (client.needsRepair) return { text: "Needs repair", tone: "unknown" };
  if (client.connected) return { text: "Connected", tone: "posted" };
  return client.canAutoConnect
    ? { text: "Not connected", tone: "draft" }
    : { text: "Set up by hand", tone: "draft" };
});
/** By hand, the app cannot tell whether it was done, so it can always be tested. */
const testable = computed(() => props.client.connected || !props.client.canAutoConnect);
const showSteps = ref(!props.client.canAutoConnect);

const root = ref<HTMLElement | null>(null);
watch(doing, async (now) => {
  if (now) return;
  await nextTick();
  // The button that was pressed may be gone, and the focus with it.
  if (document.activeElement === document.body) root.value?.focus();
});
</script>

<template>
  <article
    ref="root"
    data-entry
    :data-id="client.id"
    tabindex="0"
    class="card entry-card"
    :aria-label="`${client.name}: ${state.text}`"
  >
    <h3 class="card__title">
      <span>{{ client.name }}</span>
      <span class="chip" :class="`chip--${state.tone}`">{{ state.text }}</span>
    </h3>

    <MessageBox v-if="client.problem" kind="warning" class="q-mb-sm">
      {{ client.problem }}
    </MessageBox>

    <div class="actions">
      <q-btn
        v-if="client.canAutoConnect && (!client.connected || client.needsRepair)"
        unelevated
        no-caps
        color="primary"
        :loading="doing === 'connect'"
        :disable="!!doing"
        :aria-label="`${client.needsRepair ? 'Repair' : 'Connect'} ${client.name}`"
        @click="store.connect(client.id)"
      >
        <AppIcon :icon="client.needsRepair ? Wrench : Link2" />
        <span>{{ client.needsRepair ? "Repair" : "Connect" }}</span>
      </q-btn>
      <q-btn
        v-if="testable"
        outline
        no-caps
        :loading="doing === 'test'"
        :disable="!!doing"
        :aria-label="`Test ${client.name}`"
        @click="store.test(client.id)"
      >
        <AppIcon :icon="PlugZap" /><span>Test it</span>
      </q-btn>
      <q-btn
        v-if="client.connected"
        flat
        no-caps
        :loading="doing === 'disconnect'"
        :disable="!!doing"
        :aria-label="`Disconnect ${client.name}`"
        @click="emit('disconnect', client)"
      >
        <AppIcon :icon="Unlink" /><span>Disconnect</span>
      </q-btn>
    </div>

    <p v-if="doing === 'test'" class="muted" role="status">
      Testing. This can take up to half a minute.
    </p>
    <MessageBox v-if="outcome" :kind="outcome.kind" class="q-mt-sm">
      {{ outcome.text }}
      <div v-if="outcome.backupPath">
        The settings file as it was before is kept here: {{ outcome.backupPath }}
      </div>
    </MessageBox>
    <p v-if="client.connected && client.restartHint && !outcome" class="muted q-mt-sm">
      If {{ client.name }} does not see Tally: {{ client.restartHint }}
    </p>

    <details :open="showSteps" @toggle="showSteps = ($event.target as HTMLDetailsElement).open">
      <summary>{{ client.canAutoConnect ? "Or set it up by hand" : "How to set it up" }}</summary>
      <SetupSteps :client="client" />
    </details>
  </article>
</template>
