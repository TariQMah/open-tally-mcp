/** What the check's process reports back to the app, as one line on its own output. */
import { z } from "zod";

export const ANSWERS = [
  "confirmed",
  "cancelled",
  /** Not the password of this account. */
  "wrong",
  /** A valid password, but of another Windows account. */
  "other_account",
  /** An empty password proves nothing. */
  "no_password",
  "locked",
  /** Windows will not accept a sign-in of this account here. */
  "restricted",
  /** This PC cannot check who is there. */
  "not_possible",
  "timed_out",
  "failed",
] as const;

export const AnswerSchema = z.strictObject({ answer: z.enum(ANSWERS) });
export type Answer = (typeof ANSWERS)[number];
