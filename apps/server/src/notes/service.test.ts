import { afterEach, beforeEach, expect, test } from "bun:test";

import { MAX_ACCEPTED_NOTES, MAX_PENDING_NOTES, NOTE_MAX_LENGTH } from "@otm/shared";

import { harness, type Harness } from "../testing.ts";

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.stop();
});

const origin = { client: "Test app" };

test("a suggestion is not given to any AI until the user accepts it", () => {
  const { notes } = h.core;
  const note = notes.suggest("A", "Petrol goes to Vehicle Expenses", origin);
  expect(note).toMatchObject({ status: "pending", suggestedBy: "Test app" });
  expect(notes.accepted("A")).toEqual([]);
  expect(notes.suggest("A", "petrol goes to vehicle expenses", origin).id).toBe(note.id);
  notes.accept(note.id);
  expect(notes.accepted("A")).toHaveLength(1);
  expect(notes.accepted("B")).toEqual([]);
  notes.update(note.id, "Changed");
  notes.remove(note.id);
  expect(notes.list()).toEqual([]);
});

test("notes are kept short and few", () => {
  const { notes } = h.core;
  expect(() => notes.add("A", "x".repeat(NOTE_MAX_LENGTH + 1))).toThrow("under");
  expect(() => notes.add("A", "  ")).toThrow();
  for (let i = 0; i < MAX_PENDING_NOTES; i++) notes.suggest("A", `pending ${i}`, origin);
  expect(() => notes.suggest("A", "one more", origin)).toThrow("waiting");
  for (let i = 0; i < MAX_ACCEPTED_NOTES; i++) notes.add("A", `note ${i}`);
  expect(() => notes.add("A", "one more")).toThrow("notes");
  const [first] = notes.list("A").filter((n) => n.status === "pending");
  expect(() => notes.accept(first?.id ?? "")).toThrow("notes");
});
