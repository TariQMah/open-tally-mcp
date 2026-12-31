<script setup lang="ts">
import { ref } from "vue";

import { pages } from "../pages.ts";

const menuOpen = ref(false);
</script>

<template>
  <q-layout view="hHh Lpr fFf">
    <q-header elevated>
      <q-toolbar>
        <q-btn
          flat
          round
          dense
          icon="menu"
          aria-label="Menu"
          class="lt-md"
          @click="menuOpen = !menuOpen"
        />
        <q-toolbar-title>Open Tally MCP</q-toolbar-title>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="menuOpen" show-if-above bordered>
      <q-list>
        <q-item v-for="page in pages" :key="page.path" v-ripple clickable exact :to="page.path">
          <q-item-section avatar><q-icon :name="page.icon" /></q-item-section>
          <q-item-section>{{ page.label }}</q-item-section>
        </q-item>
      </q-list>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>
  </q-layout>
</template>
