<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(defineProps<{ kind?: "info" | "success" | "warning" | "error" }>(), {
  kind: "info",
});

const icons = { info: "info", success: "check_circle", warning: "warning", error: "error" };
const role = computed(() => (props.kind === "error" ? "alert" : "status"));
</script>

<template>
  <div class="box" :class="`box--${kind}`" :role="role">
    <q-icon :name="icons[kind]" size="22px" class="box__icon" aria-hidden="true" />
    <div class="box__body"><slot /></div>
  </div>
</template>
