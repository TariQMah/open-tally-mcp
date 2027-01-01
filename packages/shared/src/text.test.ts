import { expect, test } from "bun:test";

import { NoteSchema, NoteTextSchema } from "./note.ts";
import { oneLine, quoted, stripHidden } from "./text.ts";

const TAGGED = "\u{E0001}\u{E0069}\u{E007F}";

test("characters a person cannot see are removed, and the Indian joiners are kept", () => {
  const unseen = `\u00AD\u200B\u200E\u202E\u2060\u2066\uFEFF\u{E0100}\u{E01EF}\u{1D173}${TAGGED}`;
  expect(stripHidden(`Re${unseen}nt`)).toBe("Rent");
  expect(stripHidden("क्\u200Dष \u200C ✓ 😀")).toBe("क्\u200Dष \u200C ✓ 😀");
  expect(oneLine("a\r\nb\u2028c")).toBe("a b c");
  expect(quoted(` Say "hi"${TAGGED}\n`)).toBe('"Say \\"hi\\""');
  expect(quoted("x".repeat(200), 5)).toBe('"xxxxx…"');
});

test("letters and marks that show as nothing are removed too", () => {
  const fillers =
    "\u034F\u115F\u1160\u17B4\u180B\u180E\u180F\u2065\u3164\uFE00\uFE0F\uFFA0\u{E0FFF}";
  expect(stripHidden(`Re${fillers}nt`)).toBe("Rent");
  expect(stripHidden("✓️ ❤️")).toBe("✓ ❤");
});

test("words in Indian scripts keep their joiners, and a run of joiners becomes one", () => {
  const words = [
    // Devanagari: half form, and the eyelash ra.
    "क्\u200Dष",
    "क्\u200Cष",
    "र\u094D\u200Dय",
    // Malayalam: a chillu written the older way, and a word with a non-joiner.
    "അവന\u0D4D\u200D",
    "തമിഴ\u0D4D\u200Cനാട\u0D4D",
    // Tamil.
    "க\u0BCD\u200Cஷ",
    "ஸ\u0BCD\u200Dரீ",
  ];
  for (const word of words) expect(stripHidden(word)).toBe(word);
  expect(stripHidden("क्\u200D\u200C\u200D\u200Cष")).toBe("क्\u200Dष");
  // A hidden character between two joiners does not keep them apart.
  expect(stripHidden("a\u200C\u200B\u200Cb")).toBe("a\u200Cb");
});

test("no white space is removed", () => {
  const spaces = Array.from({ length: 0x3001 }, (_, code) => String.fromCodePoint(code))
    .filter((c) => /\p{White_Space}/u.test(c))
    .join("");
  expect(spaces.length).toBeGreaterThan(20);
  expect(stripHidden(spaces)).toBe(spaces);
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
