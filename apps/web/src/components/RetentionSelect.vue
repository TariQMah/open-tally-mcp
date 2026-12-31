<script setup lang="ts">
import type { LogRetention } from "@otm/shared";

defineProps<{ modelValue: LogRetention; disable?: boolean }>();
defineEmits<{ "update:modelValue": [value: LogRetention] }>();

const options = [
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 180, label: "180 days" },
  { value: null, label: "Always (never delete)" },
];
</script>

<template>
  <q-select
    :model-value="modelValue"
    outlined
    dense
    emit-value
    map-options
    class="retention"
    label="Keep log records for"
    :options="options"
    :disable="disable"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
