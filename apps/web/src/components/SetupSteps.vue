<script setup lang="ts">
/** Setting an AI app up by hand: the steps, and the text to paste with a Copy button. */
import type { ConnectClient } from "@otm/shared";
import { Copy } from "@lucide/vue";
import { ref } from "vue";

import { announce } from "../lib/announce.ts";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{ client: ConnectClient }>();
const box = ref<HTMLElement | null>(null);

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.client.snippet ?? "");
    announce("Copied. Now paste it into the settings file.");
  } catch {
    // The browser may refuse: select the text, so that one key copies it.
    if (box.value) getSelection()?.selectAllChildren(box.value);
    announce("The text is selected. Press Ctrl+C to copy it.");
  }
}
</script>

<template>
  <ol class="steps">
    <li v-for="step in client.steps" :key="step">{{ step }}</li>
  </ol>
  <template v-if="client.snippet">
    <pre ref="box" class="snippet" tabindex="0" :aria-label="`Text to paste into ${client.name}`">{{
      client.snippet
    }}</pre>
    <q-btn outline no-caps :aria-label="`Copy the text for ${client.name}`" @click="copy">
      <AppIcon :icon="Copy" /><span>Copy</span>
    </q-btn>
  </template>
</template>
