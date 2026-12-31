<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  open: boolean;
  title: string;
  confirmLabel: string;
  danger?: boolean;
  disable?: boolean;
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const show = computed({
  get: () => props.open,
  set: (value) => {
    if (!value) emit("cancel");
  },
});
</script>

<template>
  <q-dialog v-model="show">
    <q-card class="dialog">
      <q-card-section>
        <h2 class="dialog__title">{{ title }}</h2>
        <slot />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat no-caps label="Cancel" @click="show = false" />
        <q-btn
          unelevated
          no-caps
          :color="danger ? 'negative' : 'primary'"
          :label="confirmLabel"
          :disable="disable"
          @click="$emit('confirm')"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
