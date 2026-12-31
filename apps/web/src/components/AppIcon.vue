<script setup lang="ts">
/** Every icon of ours: one size and one stroke, and hidden from screen readers. */
import type { Component } from "vue";

withDefaults(defineProps<{ icon: Component; size?: number }>(), { size: 16 });
</script>

<template>
  <component
    :is="icon"
    :size="size"
    :stroke-width="1.75"
    class="icon"
    aria-hidden="true"
    focusable="false"
  />
</template>
