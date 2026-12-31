<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import AppIcon from "./AppIcon.vue";

const props = withDefaults(defineProps<{ kind?: "info" | "success" | "warning" | "error" }>(), {
  kind: "info",
});

const icons = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };
const role = computed(() => (props.kind === "error" ? "alert" : "status"));
</script>

<template>
  <div class="box" :class="`box--${kind}`" :role="role">
    <AppIcon :icon="icons[kind]" :size="18" />
    <div class="box__body"><slot /></div>
  </div>
</template>
