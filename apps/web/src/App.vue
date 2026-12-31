<script setup lang="ts">
import SignInScreen from "./components/SignInScreen.vue";
import MainLayout from "./layouts/MainLayout.vue";
import { useSessionStore } from "./stores/session.ts";

const session = useSessionStore();
</script>

<template>
  <MainLayout v-if="session.state === 'signedIn'" />
  <SignInScreen v-else />
</template>
