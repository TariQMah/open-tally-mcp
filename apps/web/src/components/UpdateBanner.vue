<script setup lang="ts">
/** Shown on every page while the app restarts for an update, and after it. */
import { useUpdateStore } from "../stores/update.ts";
import MessageBox from "./MessageBox.vue";

const store = useUpdateStore();
const reload = () => location.reload();
</script>

<template>
  <div class="page banner" role="status">
    <MessageBox v-if="store.restarting" :kind="store.slow ? 'warning' : 'info'">
      <template v-if="store.slow">
        <strong>Open Tally MCP has not come back yet.</strong> Start it again from the Windows Start
        menu. Nothing in Tally was changed by the update.
      </template>
      <template v-else>
        <strong>Installing the update.</strong> Open Tally MCP is restarting, and this page will
        then sign out. Open it again from the Windows Start menu, or from the icon near the clock.
      </template>
    </MessageBox>
    <MessageBox v-else-if="store.updatedTo" kind="success">
      <strong>Open Tally MCP was updated to version {{ store.updatedTo }}.</strong>
      <template v-if="store.reloadNeeded">
        Reload this page to use it.
        <div><q-btn outline no-caps label="Reload the page" @click="reload" /></div>
      </template>
    </MessageBox>
  </div>
</template>
