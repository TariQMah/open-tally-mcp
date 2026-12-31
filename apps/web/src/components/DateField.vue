<script setup lang="ts">
/**
 * A date typed as day, month, year, whatever the computer's language. What is not a date is passed
 * on as typed, so that saving refuses it instead of dropping it.
 */
import { Calendar } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import { boxText, longText, parseDate, todayIso } from "../lib/dates.ts";
import AppIcon from "./AppIcon.vue";
import CalendarGrid from "./CalendarGrid.vue";

const props = defineProps<{ modelValue: string; label: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const text = ref(boxText(props.modelValue));
/** What was last sent up, so that our own change does not rewrite the box. */
let sent = props.modelValue;
/** The date the box held when it was entered: the month and year of a day typed alone. */
let base = props.modelValue;
const calendar = ref(false);

watch(
  () => props.modelValue,
  (value) => {
    if (value !== sent) {
      sent = value;
      text.value = boxText(value);
    }
  },
);

const result = computed(() => parseDate(text.value, base || todayIso()));
const error = computed(() => (result.value.ok ? "" : result.value.error));
const hint = computed(() => {
  if (!result.value.ok) return "";
  return result.value.iso ? longText(result.value.iso) : "Day-month-year, for example 1-4-2027";
});

function send(value: string): void {
  sent = value;
  if (value !== props.modelValue) emit("update:modelValue", value);
}
/** Sent on every key, so that Ctrl+A saves what is on screen. */
function typed(value: string | number | null): void {
  text.value = String(value ?? "");
  const read = parseDate(text.value, base || todayIso());
  send(read.ok ? read.iso : text.value);
}
function tidy(): void {
  if (result.value.ok) text.value = boxText(result.value.iso);
}
function pick(iso: string): void {
  calendar.value = false;
  base = iso;
  text.value = boxText(iso);
  send(iso);
}
</script>

<template>
  <q-input
    :model-value="text"
    outlined
    dense
    stack-label
    autocomplete="off"
    :label="label"
    :hint="hint"
    :error="!!error"
    :error-message="error"
    @update:model-value="typed"
    @focus="base = result.ok && result.iso ? result.iso : base"
    @blur="tidy"
    @keydown.enter="tidy"
  >
    <template #append>
      <q-btn flat dense round size="sm" :aria-label="`Calendar for ${label}`">
        <AppIcon :icon="Calendar" />
        <q-tooltip>Pick from a calendar</q-tooltip>
        <q-menu v-model="calendar">
          <CalendarGrid :model-value="result.ok ? result.iso : ''" @pick="pick" />
        </q-menu>
      </q-btn>
    </template>
  </q-input>
</template>
