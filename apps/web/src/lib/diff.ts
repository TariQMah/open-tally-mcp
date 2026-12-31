/** Marks what differs between the entry in Tally now and the proposed one. */
import type { Ledger, Voucher, VoucherLine } from "@otm/shared";

export type Mark = "same" | "changed" | "added" | "removed";

export type LineField = "ledger" | "amount" | "bank" | "bills";

export interface LineMark {
  mark: Mark;
  fields: LineField[];
}

export const HEADER_FIELDS = ["type", "date", "voucherNumber", "reference", "narration"] as const;
export type HeaderField = (typeof HEADER_FIELDS)[number];

export interface VoucherDiff {
  header: HeaderField[];
  before: LineMark[];
  after: LineMark[];
}

/** Stable text for comparing small plain objects, whatever order their keys are in. */
function fingerprint(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}

function lineFields(before: VoucherLine, after: VoucherLine): LineField[] {
  const fields: LineField[] = [];
  if (before.ledger !== after.ledger) fields.push("ledger");
  if (before.side !== after.side || before.amountPaise !== after.amountPaise) fields.push("amount");
  if (fingerprint(before.bank) !== fingerprint(after.bank)) fields.push("bank");
  if (fingerprint(before.bills ?? []) !== fingerprint(after.bills ?? [])) fields.push("bills");
  return fields;
}

export function diffVoucher(before: Voucher, after: Voucher): VoucherDiff {
  const beforeMarks: LineMark[] = before.lines.map(() => ({ mark: "removed", fields: [] }));
  const afterMarks: LineMark[] = after.lines.map(() => ({ mark: "added", fields: [] }));
  const used = new Set<number>();
  const paired = new Set<number>();

  // Closest matches first, so that two lines of one ledger are not crossed over.
  const passes: ((a: VoucherLine, b: VoucherLine) => boolean)[] = [
    (a, b) => lineFields(a, b).length === 0,
    (a, b) => a.ledger === b.ledger && a.side === b.side,
    (a, b) => a.ledger === b.ledger,
    // A line whose ledger was replaced: same side, same amount.
    (a, b) => a.side === b.side && a.amountPaise === b.amountPaise,
  ];
  for (const matches of passes) {
    after.lines.forEach((line, index) => {
      if (paired.has(index)) return;
      const found = before.lines.findIndex((old, i) => !used.has(i) && matches(old, line));
      const old = before.lines[found];
      if (!old) return;
      used.add(found);
      paired.add(index);
      const fields = lineFields(old, line);
      const mark: Mark = fields.length === 0 ? "same" : "changed";
      beforeMarks[found] = { mark, fields };
      afterMarks[index] = { mark, fields };
    });
  }

  const header = HEADER_FIELDS.filter((field) => (before[field] ?? "") !== (after[field] ?? ""));
  return { header, before: beforeMarks, after: afterMarks };
}

export function diffLedger(before: Ledger, after: Ledger): (keyof Ledger)[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)] as (keyof Ledger)[]);
  return [...keys].filter((key) => fingerprint(before[key]) !== fingerprint(after[key]));
}
