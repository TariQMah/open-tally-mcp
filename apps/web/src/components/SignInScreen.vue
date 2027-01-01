<script setup lang="ts">
import { useSessionStore } from "../stores/session.ts";
import MessageBox from "./MessageBox.vue";

const session = useSessionStore();
const linked = location.pathname === "/approvals" && location.search.includes("draft=");
</script>

<template>
  <main class="signin">
    <h1>
      <img class="mark" src="/favicon.svg" alt="" width="32" height="32" />
      Open Tally MCP
    </h1>
    <div v-if="session.state === 'checking'" class="row items-center q-gutter-sm" role="status">
      <q-spinner size="24px" aria-hidden="true" />
      <span>Signing in…</span>
    </div>
    <template v-else-if="session.state === 'unreachable'">
      <MessageBox kind="error">{{ session.problem }}</MessageBox>
      <p>Start Open Tally MCP on this computer, then try again.</p>
      <q-btn unelevated no-caps color="primary" label="Try again" @click="session.start(null)" />
    </template>
    <template v-else>
      <h2>Please open this page again from the app</h2>
      <MessageBox v-if="session.problem" kind="warning">{{ session.problem }}</MessageBox>
      <p>
        You are not signed in, or your sign-in has ended. For your safety this page can only be
        opened by the Open Tally MCP app on this computer.
      </p>
      <MessageBox v-if="linked">
        The entry you were sent to opens by itself once you have signed in.
      </MessageBox>
      <ol class="steps">
        <li>Close this tab.</li>
        <li>Start <strong>Open Tally MCP</strong> from the Windows Start menu.</li>
        <li>The page opens again, signed in.</li>
      </ol>
    </template>
  </main>
</template>
