<script setup lang="ts">
import MessageBox from "./MessageBox.vue";

defineProps<{ loading: boolean; error: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <MessageBox v-if="error" kind="error" class="q-mb-md">
    {{ error }}
    <div><q-btn flat no-caps dense label="Try again" @click="$emit('retry')" /></div>
  </MessageBox>
  <div v-if="loading && !error" class="row items-center q-gutter-sm q-pa-md" role="status">
    <q-spinner size="24px" aria-hidden="true" />
    <span>Loading…</span>
  </div>
  <slot v-else-if="!loading" />
</template>
