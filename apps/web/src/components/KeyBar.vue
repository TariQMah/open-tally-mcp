<script setup lang="ts">
/** The keys that work just now, as at the foot of a Tally screen. */
import { X } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, shallowRef } from "vue";

import { available, dialogOpen, isTyping } from "../lib/commands.ts";
import { chordText, COMMANDS, type CommandId } from "../lib/keys.ts";
import { keyHints } from "../lib/ui.ts";
import AppIcon from "./AppIcon.vue";

const focus = shallowRef<{ target: HTMLElement | null; dialog: boolean }>({
  target: null,
  dialog: false,
});
function look(): void {
  const active = document.activeElement;
  focus.value = {
    target: active instanceof HTMLElement ? active : null,
    dialog: dialogOpen(),
  };
}
// The new focus is known only after the events have run, and a closing dialog takes a moment.
const later = () => {
  setTimeout(look, 0);
  setTimeout(look, 500);
};
onMounted(() => {
  document.addEventListener("focusin", later);
  document.addEventListener("focusout", later);
  look();
});
onBeforeUnmount(() => {
  document.removeEventListener("focusin", later);
  document.removeEventListener("focusout", later);
});

/** Shown in the menu, or too obvious to repeat. */
const LEFT_OUT = new Set<CommandId>(["previous", "next", "first", "last"]);

const shown = computed(() => {
  const actions = available(focus.value.target, focus.value.dialog);
  const typing = isTyping(focus.value.target);
  const list = COMMANDS.filter(
    (command) => !command.id.startsWith("page-") && !LEFT_OUT.has(command.id),
  ).flatMap((command) => {
    const action = actions[command.id];
    // In a text box only some keys work.
    const chord = command.chords.find((item) => !typing || item.typing);
    if (!action || !chord) return [];
    return [{ key: chordText(chord), label: action.hint ?? command.short }];
  });
  if (actions.next && !typing) list.unshift({ key: "Up / Down", label: "Move" });
  return list;
});
</script>

<template>
  <div class="keybar" role="region" aria-label="Keys you can use now">
    <ul>
      <li v-for="item in shown" :key="item.key + item.label">
        <kbd class="key">{{ item.key }}</kbd> {{ item.label }}
      </li>
    </ul>
    <q-btn flat dense round aria-label="Hide the key hints" @click="keyHints = false">
      <AppIcon :icon="X" />
      <q-tooltip>Hide the key hints. Press ? to see all keys.</q-tooltip>
    </q-btn>
  </div>
</template>
