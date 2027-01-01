<script setup lang="ts">
/** Alt+G: a searchable list of pages and main actions. None of them changes anything in Tally. */
import { Download, History, Keyboard, Monitor, Moon, Sun } from "@lucide/vue";
import { useQuasar } from "quasar";
import { type Component, computed, nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";

import { useLayer } from "../composables/useLayer.ts";
import { findActions } from "../lib/focus.ts";
import { keyText } from "../lib/keys.ts";
import { gotoOpen, helpOpen, keyHints } from "../lib/ui.ts";
import { pages } from "../pages.ts";
import { saveTheme, type Theme } from "../theme.ts";
import AppIcon from "./AppIcon.vue";

interface Item {
  label: string;
  icon: Component;
  key: string;
  run: () => void;
}

const $q = useQuasar();
const router = useRouter();
const text = ref("");
const chosen = ref(0);
useLayer({ dialog: true, actions: () => ({}) });

const theme = (value: Theme) => () => $q.dark.set(saveTheme(value));
const items = computed<Item[]>(() => [
  ...pages.map((page) => ({
    label: page.label,
    icon: page.icon,
    key: keyText(page.command),
    run: () => void router.push(page.path),
  })),
  {
    label: "Approval history",
    icon: History,
    key: "",
    run: () => void router.push("/approvals?tab=history"),
  },
  {
    label: "Updates",
    icon: Download,
    key: "",
    run: () => void router.push("/settings?section=updates"),
  },
  { label: "Show all keys", icon: Keyboard, key: "?", run: () => (helpOpen.value = true) },
  {
    label: keyHints.value ? "Hide the key hints" : "Show the key hints",
    icon: Keyboard,
    key: "",
    run: () => (keyHints.value = !keyHints.value),
  },
  { label: "Light colours", icon: Sun, key: "", run: theme("light") },
  { label: "Dark colours", icon: Moon, key: "", run: theme("dark") },
  { label: "Colours same as Windows", icon: Monitor, key: "", run: theme("auto") },
]);
const found = computed(() => findActions(items.value, text.value));
watch([text, gotoOpen], () => (chosen.value = 0));
watch(gotoOpen, (open) => {
  if (open) text.value = "";
});

function choose(item: Item | undefined): void {
  if (!item) return;
  gotoOpen.value = false;
  item.run();
}
async function move(step: number): Promise<void> {
  const count = found.value.length;
  if (count) chosen.value = (chosen.value + step + count) % count;
  await nextTick();
  document.getElementById(`goto-${chosen.value}`)?.scrollIntoView({ block: "nearest" });
}
</script>

<template>
  <q-dialog v-model="gotoOpen" position="top">
    <q-card class="dialog goto" aria-label="Go to">
      <q-input
        v-model="text"
        borderless
        autofocus
        placeholder="Go to…"
        input-class="goto__input"
        aria-label="Go to a page or action"
        role="combobox"
        aria-expanded="true"
        aria-controls="goto-list"
        :aria-activedescendant="found.length ? `goto-${chosen}` : undefined"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="choose(found[chosen])"
      />
      <ul id="goto-list" class="goto__list" role="listbox" aria-label="Pages and actions">
        <li
          v-for="(item, index) in found"
          :id="`goto-${index}`"
          :key="item.label"
          role="option"
          :aria-selected="index === chosen"
          @mousemove="chosen = index"
          @click="choose(item)"
        >
          <AppIcon :icon="item.icon" />
          <span>{{ item.label }}</span>
          <kbd v-if="item.key" class="key">{{ item.key }}</kbd>
        </li>
      </ul>
      <p v-if="!found.length" class="muted goto__none" role="status">Nothing by that name.</p>
    </q-card>
  </q-dialog>
</template>
