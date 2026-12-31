import {
  CompaniesResponseSchema,
  type Company,
  type Note,
  NoteDeleteResponseSchema,
  NoteListResponseSchema,
  NoteResponseSchema,
  NoteTextSchema,
} from "@otm/shared";
import { defineStore } from "pinia";
import { ref } from "vue";

import { messageOf, request } from "../api/client.ts";

export const useCompaniesStore = defineStore("companies", () => {
  const companies = ref<Company[] | null>(null);
  const notes = ref<Note[] | null>(null);
  const error = ref("");
  const noteError = ref("");
  const busy = ref(false);

  async function load(): Promise<void> {
    try {
      const [list, all] = await Promise.all([
        request("GET", "/api/companies", CompaniesResponseSchema),
        request("GET", "/api/notes", NoteListResponseSchema),
      ]);
      companies.value = list.companies;
      notes.value = all.notes;
      error.value = "";
    } catch (failure) {
      error.value = messageOf(failure);
    }
  }

  async function noteAction(work: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      await work();
      noteError.value = "";
      return true;
    } catch (failure) {
      noteError.value = messageOf(failure);
      return false;
    } finally {
      busy.value = false;
    }
  }

  function put(note: Note): void {
    const list = notes.value ?? [];
    const index = list.findIndex((item) => item.id === note.id);
    notes.value = index < 0 ? [...list, note] : list.map((item, i) => (i === index ? note : item));
  }

  function checked(text: string): string | null {
    const parsed = NoteTextSchema.safeParse(text);
    if (parsed.success) return parsed.data;
    noteError.value = parsed.error.issues[0]?.message ?? "Check the note.";
    return null;
  }

  const address = (id: string) => `/api/notes/${encodeURIComponent(id)}`;

  async function add(company: string, text: string): Promise<boolean> {
    const clean = checked(text);
    if (clean === null) return false;
    return noteAction(async () => {
      const body = { company, text: clean };
      put((await request("POST", "/api/notes", NoteResponseSchema, body)).note);
    });
  }

  async function edit(id: string, text: string): Promise<boolean> {
    const clean = checked(text);
    if (clean === null) return false;
    return noteAction(async () => {
      put((await request("PUT", address(id), NoteResponseSchema, { text: clean })).note);
    });
  }

  const accept = (id: string) =>
    noteAction(async () => {
      put((await request("POST", `${address(id)}/accept`, NoteResponseSchema)).note);
    });

  /** Also how a suggestion is dismissed. */
  const remove = (id: string) =>
    noteAction(async () => {
      await request("DELETE", address(id), NoteDeleteResponseSchema);
      notes.value = (notes.value ?? []).filter((note) => note.id !== id);
    });

  return { companies, notes, error, noteError, busy, load, add, edit, accept, remove };
});
