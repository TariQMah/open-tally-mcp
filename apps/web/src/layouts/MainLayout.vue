<script setup lang="ts">
import { useQuasar } from "quasar";
import { computed, ref } from "vue";

import { usePolling } from "../composables/usePolling.ts";
import { pages } from "../pages.ts";
import { useStatusStore } from "../stores/status.ts";
import { saveTheme, type Theme } from "../theme.ts";

const $q = useQuasar();
const status = useStatusStore();
const menuOpen = ref(false);
usePolling(() => status.refresh(), 8);

const connection = computed(() => {
  if (status.error) return { icon: "error", text: "App not answering" };
  if (!status.status) return { icon: "hourglass_empty", text: "Checking…" };
  return status.status.tally.connected
    ? { icon: "check_circle", text: "Tally connected" }
    : { icon: "error", text: "Tally not connected" };
});

const forYou = computed(() => (status.status?.pendingDrafts ?? 0) + status.needsCheck);
const forYouText = computed(() => {
  const waiting = `${status.status?.pendingDrafts ?? 0} waiting for approval`;
  return status.needsCheck ? `${waiting}, ${status.needsCheck} to check in Tally` : waiting;
});

const themes: { value: Theme; label: string; icon: string }[] = [
  { value: "auto", label: "Same as Windows", icon: "brightness_auto" },
  { value: "light", label: "Light", icon: "light_mode" },
  { value: "dark", label: "Dark", icon: "dark_mode" },
];
const setTheme = (theme: Theme) => $q.dark.set(saveTheme(theme));

function skip(): void {
  document.getElementById("content")?.focus();
}
</script>

<template>
  <q-layout view="hHh Lpr fFf">
    <a class="skip" href="#content" @click.prevent="skip">Skip to content</a>
    <q-header bordered class="bar">
      <q-toolbar>
        <q-btn
          flat
          round
          dense
          icon="menu"
          aria-label="Menu"
          :aria-expanded="menuOpen"
          class="lt-md"
          @click="menuOpen = !menuOpen"
        />
        <q-toolbar-title>Open Tally MCP</q-toolbar-title>
        <router-link to="/" class="connection" role="status">
          <q-icon :name="connection.icon" size="20px" aria-hidden="true" />
          <span>{{ connection.text }}</span>
        </router-link>
        <q-btn flat round dense icon="contrast" aria-label="Light or dark colours">
          <q-menu>
            <q-list>
              <q-item
                v-for="theme in themes"
                :key="theme.value"
                v-close-popup
                clickable
                @click="setTheme(theme.value)"
              >
                <q-item-section avatar><q-icon :name="theme.icon" /></q-item-section>
                <q-item-section>{{ theme.label }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="menuOpen" show-if-above bordered :width="230">
      <nav aria-label="Main">
        <q-list>
          <q-item
            v-for="page in pages"
            :key="page.path"
            clickable
            :exact="page.path === '/'"
            :to="page.path"
          >
            <q-item-section avatar><q-icon :name="page.icon" /></q-item-section>
            <q-item-section>{{ page.label }}</q-item-section>
            <q-item-section v-if="page.path === '/approvals' && forYou" side>
              <span
                class="count"
                :class="{ 'count--check': status.needsCheck }"
                :aria-label="forYouText"
                :title="forYouText"
              >
                {{ forYou }}
              </span>
            </q-item-section>
          </q-item>
        </q-list>
      </nav>
    </q-drawer>

    <q-page-container>
      <main id="content" tabindex="-1">
        <router-view />
      </main>
    </q-page-container>
  </q-layout>
</template>
