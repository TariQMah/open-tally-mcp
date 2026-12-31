<script setup lang="ts">
/** A small month to pick a date from with the mouse; arrows and Enter work too. */
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { computed, nextTick, ref } from "vue";

import {
  addDays,
  fromIso,
  longText,
  monthGrid,
  monthTitle,
  todayIso,
  toIso,
} from "../lib/dates.ts";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ pick: [iso: string] }>();

const today = todayIso();
const focused = ref(fromIso(props.modelValue) ? props.modelValue : today);
const shown = computed(() => fromIso(focused.value)!);
const weeks = computed(() => monthGrid(shown.value.year, shown.value.month));
const isoOf = (day: number) => toIso({ ...shown.value, day });

function turn(step: number): void {
  const { year, month } = shown.value;
  const next = new Date(Date.UTC(year, month - 1 + step, 1));
  focused.value = next.toISOString().slice(0, 10);
}
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
const grid = ref<HTMLElement | null>(null);
async function onKeydown(event: KeyboardEvent): Promise<void> {
  const step = STEPS[event.key];
  if (!step || event.altKey || event.ctrlKey) return;
  event.preventDefault();
  focused.value = addDays(focused.value, step);
  await nextTick();
  grid.value?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
}
</script>

<template>
  <div class="calendar">
    <div class="calendar__head">
      <q-btn flat dense round aria-label="Previous month" @click="turn(-1)">
        <AppIcon :icon="ChevronLeft" />
      </q-btn>
      <span aria-live="polite">{{ monthTitle(shown.year, shown.month) }}</span>
      <q-btn flat dense round aria-label="Next month" @click="turn(1)">
        <AppIcon :icon="ChevronRight" />
      </q-btn>
    </div>
    <table ref="grid" @keydown="onKeydown">
      <thead>
        <tr>
          <th v-for="day in ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']" :key="day" scope="col">
            {{ day }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(week, row) in weeks" :key="row">
          <td v-for="(day, column) in week" :key="column">
            <button
              v-if="day"
              type="button"
              :tabindex="isoOf(day) === focused ? 0 : -1"
              :class="{ 'is-chosen': isoOf(day) === modelValue, 'is-today': isoOf(day) === today }"
              :aria-label="longText(isoOf(day))"
              :aria-pressed="isoOf(day) === modelValue"
              @click="emit('pick', isoOf(day))"
            >
              {{ day }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
