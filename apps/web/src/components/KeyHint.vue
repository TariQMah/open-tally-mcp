<script setup lang="ts">
import { type CommandId, keyText } from "../lib/keys.ts";

defineProps<{ id: CommandId }>();
</script>

<template>
  <kbd class="key" aria-hidden="true">{{ keyText(id) }}</kbd>
</template>
