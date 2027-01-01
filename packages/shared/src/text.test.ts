import { expect, test } from "bun:test";

import { NoteSchema, NoteTextSchema } from "./note.ts";
import { oneLine, quoted, stripHidden } from "./text.ts";

const TAGGED = "\u{E0001}\u{E0069}\u{E007F}";

test("characters a person cannot see are removed, and the Indian joiners are kept", () => {
  const unseen = `\u00AD\u200B\u200E\u202E\u2060\u2066\uFEFF\u{E0100}\u{E01EF}\u{1D173}${TAGGED}`;
  expect(stripHidden(`Re${unseen}nt`)).toBe("Rent");
  expect(stripHidden("क्\u200Dष \u200C ✓️ 😀")).toBe("क्\u200Dष \u200C ✓️ 😀");
  expect(oneLine("a\r\nb\u2028c")).toBe("a b c");
  expect(quoted(` Say "hi"${TAGGED}\n`)).toBe('"Say \\"hi\\""');
  expect(quoted("x".repeat(200), 5)).toBe('"xxxxx…"');
});

test("a note is cleaned when written, and one stored earlier when read", () => {
  expect(NoteTextSchema.parse(` Petrol${TAGGED} is fuel `)).toBe("Petrol is fuel");
  expect(NoteTextSchema.safeParse(TAGGED).success).toBe(false);
  const stored = {
    id: "n",
    company: "A",
    status: "accepted",
    suggestedBy: null,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  };
  expect(NoteSchema.parse({ ...stored, text: `Petrol${TAGGED} is fuel` }).text).toBe(
    "Petrol is fuel",
  );
  // One that is nothing but hidden characters must not stop the list from loading.
  expect(NoteSchema.parse({ ...stored, text: TAGGED }).text).toBe("");
});
