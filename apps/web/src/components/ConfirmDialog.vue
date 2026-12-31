<script setup lang="ts">
import { computed, ref } from "vue";

import { useConfirmGuard } from "../composables/useConfirmGuard.ts";
import { useLayer } from "../composables/useLayer.ts";
import { guard } from "../lib/keys.ts";

const props = defineProps<{
  open: boolean;
  title: string;
  confirmLabel: string;
  danger?: boolean;
  disable?: boolean;
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

/** The focus goes into the dialog, unless a box in it (the PIN) already took it. */
const card = ref<{ $el: HTMLElement } | null>(null);
function takeFocus(): void {
  const element = card.value?.$el;
  if (element && !element.contains(document.activeElement)) element.focus();
}

const show = computed({
  get: () => props.open,
  set: (value) => {
    if (!value) emit("cancel");
  },
});

const mayConfirm = useConfirmGuard(() => props.open);
function confirm(): void {
  if (props.disable || !mayConfirm()) return;
  guard.changed();
  emit("confirm");
}
const action = () => ({ run: confirm, hint: props.confirmLabel });
useLayer({
  dialog: true,
  actions: () => (props.open ? { accept: action(), open: action() } : {}),
});
</script>

<template>
  <q-dialog v-model="show" @show="takeFocus">
    <q-card ref="card" class="dialog" tabindex="-1">
      <form data-accept @submit.prevent="confirm">
        <q-card-section>
          <h2 class="dialog__title">{{ title }}</h2>
          <slot />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="show = false" />
          <q-btn
            unelevated
            no-caps
            type="submit"
            :color="danger ? 'negative' : 'primary'"
            :label="confirmLabel"
            :disable="disable"
          />
        </q-card-actions>
      </form>
    </q-card>
  </q-dialog>
</template>
