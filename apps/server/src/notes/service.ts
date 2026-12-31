/** Company notes: the user's apply at once, an AI's wait until the user accepts them. */
import {
  MAX_ACCEPTED_NOTES,
  MAX_PENDING_NOTES,
  NoteSchema,
  NoteTextSchema,
  type Note,
} from "@otm/shared";
import { and, asc, count, eq } from "drizzle-orm";

import type { ChangeOrigin, NoteService } from "../changes/types.ts";
import type { Db } from "../db/open.ts";
import { notes } from "../db/schema.ts";

/** `message` is safe to show to the user or give to the AI. */
export class NoteError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 422 = 422,
  ) {
    super(message);
    this.name = "NoteError";
  }
}

export class Notes implements NoteService {
  constructor(private readonly db: Db) {}

  list(company?: string): Note[] {
    return this.db.orm
      .select()
      .from(notes)
      .where(company === undefined ? undefined : eq(notes.company, company))
      .orderBy(asc(notes.company), asc(notes.createdAt))
      .all()
      .map((row) => NoteSchema.parse(row));
  }

  companies(): string[] {
    return this.db.orm
      .selectDistinct({ company: notes.company })
      .from(notes)
      .all()
      .map((r) => r.company);
  }

  accepted(company: string): Note[] {
    return this.list(company).filter((n) => n.status === "accepted");
  }

  /** A note written by the user. */
  add(company: string, text: string): Note {
    this.#requireRoom(company, "accepted");
    return this.#insert(company, this.#text(text), "accepted", null);
  }

  suggest(company: string, text: string, origin: ChangeOrigin): Note {
    if (company.trim() === "" || company.length > 200) throw new NoteError("Name the company.");
    const clean = this.#text(text);
    // The same suggestion again is not stored twice.
    const same = this.list(company).find((n) => n.text.toLowerCase() === clean.toLowerCase());
    if (same) return same;
    this.#requireRoom(company, "pending");
    return this.#insert(company, clean, "pending", origin.client);
  }

  update(id: string, text: string): Note {
    this.#require(id);
    this.db.orm
      .update(notes)
      .set({ text: this.#text(text), updatedAt: new Date().toISOString() })
      .where(eq(notes.id, id))
      .run();
    return this.#require(id);
  }

  accept(id: string): Note {
    const note = this.#require(id);
    if (note.status === "accepted") return note;
    this.#requireRoom(note.company, "accepted");
    this.db.orm
      .update(notes)
      .set({ status: "accepted", updatedAt: new Date().toISOString() })
      .where(eq(notes.id, id))
      .run();
    return this.#require(id);
  }

  remove(id: string): void {
    this.#require(id);
    this.db.orm.delete(notes).where(eq(notes.id, id)).run();
    this.db.scrub();
  }

  #text(text: string): string {
    const result = NoteTextSchema.safeParse(text);
    if (!result.success) throw new NoteError(result.error.issues[0]?.message ?? "Check the note.");
    return result.data;
  }

  #require(id: string): Note {
    const row = this.db.orm.select().from(notes).where(eq(notes.id, id)).get();
    if (!row) throw new NoteError("That note no longer exists.", 404);
    return NoteSchema.parse(row);
  }

  #requireRoom(company: string, status: Note["status"]): void {
    const row = this.db.orm
      .select({ n: count() })
      .from(notes)
      .where(and(eq(notes.company, company), eq(notes.status, status)))
      .get();
    const max = status === "accepted" ? MAX_ACCEPTED_NOTES : MAX_PENDING_NOTES;
    if ((row?.n ?? 0) < max) return;
    throw new NoteError(
      status === "accepted"
        ? `A company can have ${max} notes. Delete or merge some first.`
        : `There are already ${max} suggestions waiting for the user. Ask them to review these first.`,
      409,
    );
  }

  #insert(company: string, text: string, status: Note["status"], by: string | null): Note {
    const now = new Date().toISOString();
    const note = { id: crypto.randomUUID(), company, text, status, suggestedBy: by };
    this.db.orm
      .insert(notes)
      .values({ ...note, createdAt: now, updatedAt: now })
      .run();
    return this.#require(note.id);
  }
}
