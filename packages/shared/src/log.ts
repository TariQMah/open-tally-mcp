import { z } from "zod";

import { OperationSchema, TargetSchema } from "./draft.ts";
import { LedgerSchema } from "./ledger.ts";
import { ModeSchema } from "./settings.ts";
import { VoucherSchema } from "./voucher.ts";

const EntrySchema = z.union([VoucherSchema, LedgerSchema]).nullable();

export const LogEntrySchema = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  company: z.string(),
  operation: OperationSchema,
  target: TargetSchema,
  draftId: z.string().nullable(),
  originClient: z.string(),
  /** The mode in force when the change was made. */
  mode: ModeSchema,
  /** Who approved it in the web page; `null` in Direct Write. */
  approvedBy: z.string().nullable(),
  /** `rejected`: the user turned it down, and it is not in Tally. */
  outcome: z.enum(["posted", "failed", "unknown", "rejected"]),
  message: z.string(),
  /** Posted, but Tally saved it differently from what was asked: the user should check it. */
  savedDifferently: z.boolean(),
  before: EntrySchema,
  after: EntrySchema,
});
export type LogEntry = z.infer<typeof LogEntrySchema>;
