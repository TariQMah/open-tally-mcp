/**
 * Company notes: short instructions about how one company keeps its books. A note suggested by an
 * AI app stays `pending`, and is not given to any AI, until the user accepts it.
 */
import { z } from "zod";

import { stripHidden } from "./text.ts";

export const NOTE_MAX_LENGTH = 300;
/** Kept few, so that notes do not crowd out smaller models. */
export const MAX_ACCEPTED_NOTES = 20;
export const MAX_PENDING_NOTES = 10;

const visible = z.string().transform(stripHidden);

export const NoteTextSchema = visible.pipe(
  z
    .string()
    .trim()
    .min(1, "Write the note.")
    .max(NOTE_MAX_LENGTH, `Keep a note under ${NOTE_MAX_LENGTH} characters.`),
);

export const NoteSchema = z.object({
  id: z.string().min(1),
  company: z.string().min(1),
  /** Cleaned again here, for notes stored before hidden characters were removed. */
  text: visible,
  status: z.enum(["pending", "accepted"]),
  /** The AI app that suggested it; `null` when the user wrote it. */
  suggestedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Note = z.infer<typeof NoteSchema>;
