<script setup lang="ts">
import { type Company, type Mode, ModeSchema } from "@otm/shared";
import { computed, ref } from "vue";

import CompanyNotes from "../components/CompanyNotes.vue";
import GuardedConfirm from "../components/GuardedConfirm.vue";
import MessageBox from "../components/MessageBox.vue";
import PageState from "../components/PageState.vue";
import { usePolling } from "../composables/usePolling.ts";
import { useEntryList } from "../composables/useEntryList.ts";
import { useLayer } from "../composables/useLayer.ts";
import { useGuardedSave } from "../composables/useGuardedSave.ts";
import { MODE_LABELS } from "../lib/format.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import { useSettingsStore } from "../stores/settings.ts";

const store = useCompaniesStore();
const settings = useSettingsStore();
usePolling(() => Promise.all([store.load(), settings.load()]), 10);

const perCompany = computed(() => !!settings.settings?.perCompanyModesEnabled);
const options = computed(() => [
  {
    value: "",
    label: `Same as general (${MODE_LABELS[settings.settings?.mode ?? "approval"]})`,
  },
  ...ModeSchema.options.map((value) => ({ value, label: MODE_LABELS[value] })),
]);

const guard = useGuardedSave(() => store.load());

function choose(company: Company, mode: Mode | ""): void {
  const modes = { ...settings.settings?.companyModes };
  if (mode) modes[company.name] = mode;
  else delete modes[company.name];
  void guard.apply({ companyModes: modes });
}

const page = ref<{ $el: HTMLElement } | null>(null);
const list = useEntryList(computed(() => page.value?.$el ?? null));
useLayer({ actions: list.actions });
</script>

<template>
  <q-page ref="page" class="page">
    <h1>Companies</h1>
    <p>
      Notes tell AI apps how you keep each company’s books, so every new chat starts with them. They
      never change the mode or approve anything.
    </p>
    <MessageBox v-if="settings.error && !guard.state.patch" kind="error" class="q-mb-md">
      {{ settings.error }}
    </MessageBox>
    <PageState :loading="!store.companies" :error="store.error" @retry="store.load()">
      <MessageBox v-if="!store.companies?.length">
        No company yet. Open a company in TallyPrime and it appears here.
      </MessageBox>
      <section v-for="company in store.companies" :key="company.name" class="card">
        <div class="company">
          <h2>{{ company.name }}</h2>
          <span class="chip" :class="company.open ? 'chip--posted' : ''">
            {{ company.open ? "Open in Tally" : "Not open" }}
          </span>
          <q-space />
          <q-select
            v-if="perCompany"
            :model-value="company.overrideMode ?? ''"
            outlined
            dense
            emit-value
            map-options
            class="mode-select"
            :label="`Mode for ${company.name}`"
            :options="options"
            :disable="settings.saving"
            @update:model-value="choose(company, $event)"
          />
        </div>
        <CompanyNotes :company="company.name" />
      </section>
    </PageState>

    <GuardedConfirm :guard="guard" />
  </q-page>
</template>
