<script setup lang="ts">
import { type Note, NOTE_MAX_LENGTH } from "@otm/shared";
import { Pencil, Trash2 } from "@lucide/vue";
import { computed, nextTick, ref } from "vue";

import { useLayer } from "../composables/useLayer.ts";
import type { Actions } from "../lib/commands.ts";
import { useUnsaved } from "../lib/unsaved.ts";
import { useCompaniesStore } from "../stores/companies.ts";
import AppIcon from "./AppIcon.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import MessageBox from "./MessageBox.vue";

const props = defineProps<{ company: string }>();
const store = useCompaniesStore();

const mine = computed(() => (store.notes ?? []).filter((note) => note.company === props.company));
const suggestions = computed(() => mine.value.filter((note) => note.status === "pending"));
const accepted = computed(() => mine.value.filter((note) => note.status === "accepted"));

const added = ref("");
const editingId = ref("");
const editText = ref("");
const removing = ref<Note | null>(null);
useUnsaved(() => {
  const changed = accepted.value.find((note) => note.id === editingId.value);
  return !!added.value.trim() || (!!changed && changed.text !== editText.value);
});

async function add(): Promise<void> {
  if (await store.add(props.company, added.value)) added.value = "";
}
function startEdit(note: Note): void {
  editingId.value = note.id;
  editText.value = note.text;
}
async function save(): Promise<void> {
  if (await store.edit(editingId.value, editText.value)) editingId.value = "";
}
async function remove(): Promise<void> {
  const note = removing.value;
  removing.value = null;
  if (note) await store.remove(note.id);
}

const root = ref<HTMLElement | null>(null);
const focusNote = async (id: string) => {
  await nextTick();
  root.value?.querySelector<HTMLElement>(`[data-note="${CSS.escape(id)}"]`)?.focus();
};
function stopEditing(): void {
  const id = editingId.value;
  editingId.value = "";
  void focusNote(id);
}
function noteActions(target: HTMLElement | null): Actions {
  const id = target?.closest<HTMLElement>("[data-note]")?.dataset["note"];
  const note = accepted.value.find((item) => item.id === id);
  if (!note) return {};
  if (editingId.value === note.id) return { back: { run: stopEditing } };
  return {
    edit: { run: () => startEdit(note) },
    remove: { hint: "Delete note", run: () => (removing.value = note) },
  };
}
useLayer({ actions: noteActions, within: () => root.value });
</script>

<template>
  <div ref="root">
    <MessageBox v-if="store.noteError" kind="error" class="q-mb-sm">
      {{ store.noteError }}
    </MessageBox>

    <div v-if="suggestions.length" class="suggestions">
      <h4>Suggested by AI apps</h4>
      <p class="muted">
        A suggestion is not used until you accept it, because text hidden in an entry could
        otherwise slip an instruction into every later chat.
      </p>
      <ul class="notes">
        <li v-for="note in suggestions" :key="note.id">
          <div class="notes__text">
            {{ note.text }}
            <div class="muted">Suggested by {{ note.suggestedBy }}</div>
          </div>
          <q-btn outline no-caps dense label="Accept" @click="store.accept(note.id)" />
          <q-btn flat no-caps dense label="Dismiss" @click="store.remove(note.id)" />
        </li>
      </ul>
    </div>

    <h4>Notes</h4>
    <p v-if="!accepted.length" class="muted">
      No notes yet. For example: “Petrol goes to Vehicle Expenses”.
    </p>
    <ul class="notes">
      <li
        v-for="note in accepted"
        :key="note.id"
        :data-note="note.id"
        data-entry
        :tabindex="editingId === note.id ? -1 : 0"
      >
        <form v-if="editingId === note.id" class="notes__form" data-accept @submit.prevent="save">
          <q-input
            v-model="editText"
            outlined
            dense
            autofocus
            counter
            :maxlength="NOTE_MAX_LENGTH"
            label="Note"
          />
          <q-btn unelevated no-caps dense type="submit" color="primary" label="Save" />
          <q-btn flat no-caps dense label="Cancel" @click="editingId = ''" />
        </form>
        <template v-else>
          <div class="notes__text">{{ note.text }}</div>
          <q-btn flat round dense :aria-label="`Edit note: ${note.text}`" @click="startEdit(note)">
            <AppIcon :icon="Pencil" />
            <q-tooltip>Edit (Ctrl+Enter)</q-tooltip>
          </q-btn>
          <q-btn
            flat
            round
            dense
            :aria-label="`Delete note: ${note.text}`"
            @click="removing = note"
          >
            <AppIcon :icon="Trash2" />
            <q-tooltip>Delete (Alt+D)</q-tooltip>
          </q-btn>
        </template>
      </li>
    </ul>

    <form class="notes__form" data-accept @submit.prevent="add">
      <q-input
        v-model="added"
        outlined
        dense
        counter
        :maxlength="NOTE_MAX_LENGTH"
        :label="`Add a note for ${company}`"
      />
      <q-btn
        outline
        no-caps
        type="submit"
        label="Add note"
        :disable="!added.trim()"
        :loading="store.busy"
      />
    </form>

    <ConfirmDialog
      :open="!!removing"
      title="Delete this note?"
      confirm-label="Delete"
      danger
      @cancel="removing = null"
      @confirm="remove"
    >
      <p>{{ removing?.text }}</p>
    </ConfirmDialog>
  </div>
</template>
