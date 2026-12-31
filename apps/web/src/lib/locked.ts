/**
 * Lines of an existing voucher that must be sent back as they are (they hold GST or similar
 * details that this app cannot rewrite).
 */
import type { LockedLedger, Voucher } from "@otm/shared";

import { type LineForm, toVoucherForm } from "./voucherForm.ts";

export const LOCKED_REASON =
  "It holds details, such as GST rates, that would be lost. Change it in Tally if it is wrong.";

export interface Lock {
  reason: string;
  /** The line as Tally has it. */
  original: LineForm;
  /** False when the proposed line differs, so it has to be put back before saving. */
  intact: boolean;
}

const same = (a: LineForm, b: LineForm): boolean =>
  JSON.stringify([a.ledger.trim(), a.debit, a.credit, a.bank, a.bills]) ===
  JSON.stringify([b.ledger.trim(), b.debit, b.credit, b.bank, b.bills]);

/** For each line of the form, its lock or `null`. */
export function lineLocks(
  lines: readonly LineForm[],
  before: Voucher | null,
  locked: readonly LockedLedger[] | undefined,
): (Lock | null)[] {
  if (!before || !locked?.length) return lines.map(() => null);
  const reasons = new Map(locked.map((item) => [item.ledger.trim(), item.reason]));
  const free = toVoucherForm(before).lines.filter((line) => reasons.has(line.ledger.trim()));
  // Exact matches are claimed first, so that two lines of one ledger are not crossed over.
  const exact = lines.map((line) => {
    const index = free.findIndex((old) => same(old, line));
    return index < 0 ? null : free.splice(index, 1)[0]!;
  });
  return lines.map((line, i) => {
    let original = exact[i];
    if (!original) {
      const index = free.findIndex((old) => old.ledger.trim() === line.ledger.trim());
      if (index >= 0) original = free.splice(index, 1)[0]!;
    }
    if (!original) return null;
    const reason = reasons.get(original.ledger.trim()) ?? LOCKED_REASON;
    return { reason, original, intact: !!exact[i] };
  });
}
