<script setup lang="ts">
import { Link2 } from "@lucide/vue";

import AppIcon from "../components/AppIcon.vue";
</script>

<template>
  <q-page class="page page--narrow">
    <h1>Connect</h1>
    <div class="empty">
      <AppIcon :icon="Link2" :size="28" />
      <h2>Connecting AI apps from here is coming later</h2>
      <p>
        This version cannot yet connect your AI app with one click. A later version will list the AI
        apps on this computer, each with a Connect button.
      </p>
      <p>Until then, follow the instructions that came with this version.</p>
    </div>
  </q-page>
</template>
