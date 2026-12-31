/**
 * Company notes: short instructions about how one company keeps its books. A note suggested by an
 * AI app stays `pending`, and is not given to any AI, until the user accepts it.
 */
import { z } from "zod";

export const NOTE_MAX_LENGTH = 300;
/** Kept few, so that notes do not crowd out smaller models. */
export const MAX_ACCEPTED_NOTES = 20;
export const MAX_PENDING_NOTES = 10;

export const NoteTextSchema = z
  .string()
  .trim()
  .min(1, "Write the note.")
  .max(NOTE_MAX_LENGTH, `Keep a note under ${NOTE_MAX_LENGTH} characters.`);

export const NoteSchema = z.object({
  id: z.string().min(1),
  company: z.string().min(1),
  text: NoteTextSchema,
  status: z.enum(["pending", "accepted"]),
  /** The AI app that suggested it; `null` when the user wrote it. */
  suggestedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Note = z.infer<typeof NoteSchema>;
