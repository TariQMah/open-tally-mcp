<script setup lang="ts">
/**
 * A date box. The browser shows numbers in its own language's order, so the chosen date is also
 * written in words.
 */
import { computed } from "vue";

import { formatDate } from "../lib/format.ts";

const props = defineProps<{ modelValue: string; label: string }>();
defineEmits<{ "update:modelValue": [value: string] }>();

const words = computed(() => (props.modelValue ? formatDate(props.modelValue) : ""));
</script>

<template>
  <q-input
    :model-value="modelValue"
    outlined
    dense
    type="date"
    stack-label
    :label="label"
    :hint="words"
    @update:model-value="$emit('update:modelValue', String($event ?? ''))"
  />
</template>
