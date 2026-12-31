<script setup lang="ts">
import { computed } from "vue";

import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import { MODE_EXPLANATIONS, MODE_LABELS } from "../lib/format.ts";
import { useStatusStore } from "../stores/status.ts";

const store = useStatusStore();
const status = computed(() => store.status);
</script>

<template>
  <q-page class="page">
    <h1>Home</h1>
    <PageState :loading="!status" :error="store.error" @retry="store.refresh()">
      <template v-if="status">
        <MessageBox v-if="!status.tally.connected" kind="error" class="q-mb-md">
          <h2>Tally is not connected</h2>
          <p>{{ status.tally.message }}</p>
          <ol class="steps">
            <li>Open TallyPrime on this computer and keep it open.</li>
            <li>In Tally, press F1 (Help), then Settings, then Connectivity.</li>
            <li>
              Set “TallyPrime acts as” to Both, with port {{ status.tally.port }}. Restart Tally.
            </li>
          </ol>
          <p>This page updates by itself once Tally answers.</p>
        </MessageBox>
        <MessageBox v-else-if="!status.openCompanies.length" kind="warning" class="q-mb-md">
          <h2>No company is open in Tally</h2>
          <p>Open a company in TallyPrime. AI apps can only work with a company that is open.</p>
        </MessageBox>

        <MessageBox v-if="store.needsCheck" kind="warning" class="q-mb-md">
          <h2>
            {{
              store.needsCheck === 1
                ? "1 entry needs checking in Tally"
                : `${store.needsCheck} entries need checking in Tally`
            }}
          </h2>
          <p>Tally stopped answering while saving. Do not enter these again yet.</p>
          <q-btn unelevated no-caps color="primary" to="/approvals" label="Check now" />
        </MessageBox>

        <div class="tiles">
          <section class="card">
            <h2>Waiting for your approval</h2>
            <p class="big">{{ status.pendingDrafts }}</p>
            <q-btn
              unelevated
              no-caps
              color="primary"
              to="/approvals"
              :label="status.pendingDrafts ? 'Check and approve' : 'View approvals'"
            />
          </section>
          <section class="card">
            <h2>Tally</h2>
            <p class="with-icon">
              <q-icon
                :name="status.tally.connected ? 'check_circle' : 'error'"
                :class="status.tally.connected ? 'good' : 'bad'"
                size="22px"
                aria-hidden="true"
              />
              <strong>{{ status.tally.connected ? "Connected" : "Not connected" }}</strong>
            </p>
            <h3>Open company</h3>
            <ul v-if="status.openCompanies.length" class="plain">
              <li v-for="name in status.openCompanies" :key="name">{{ name }}</li>
            </ul>
            <p v-else class="muted">None</p>
          </section>
          <section class="card">
            <h2>Current mode</h2>
            <p>
              <strong>{{ MODE_LABELS[status.mode] }}</strong>
            </p>
            <p>{{ MODE_EXPLANATIONS[status.mode] }}</p>
            <q-btn outline no-caps to="/settings" label="Change mode" />
          </section>
        </div>

        <MessageBox v-if="status.mode === 'direct'" kind="warning" class="q-mt-md">
          Direct Write is on. Entries from AI apps go into Tally without your approval.
        </MessageBox>

        <details class="help">
          <summary>Using Tally in Education mode?</summary>
          <p>
            Without a licence, TallyPrime only takes entries dated the 1st, 2nd or 31st of a month.
            Ask for one of those dates, or activate your Tally licence.
          </p>
        </details>
        <p class="muted">Version {{ status.version }}</p>
      </template>
    </PageState>
  </q-page>
</template>
