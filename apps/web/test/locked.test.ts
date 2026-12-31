import { describe, expect, test } from "bun:test";

import { VoucherSchema } from "@otm/shared";

import { lineLocks } from "../src/lib/locked.ts";
import { toVoucherForm } from "../src/lib/voucherForm.ts";

const before = VoucherSchema.parse({
  type: "journal",
  date: "2027-04-01",
  lines: [
    { ledger: "Freight", side: "debit", amountPaise: 1000 },
    { ledger: "Cash", side: "credit", amountPaise: 1000 },
  ],
});

describe("lines that must stay", () => {
  test("are fixed while they match Tally", () => {
    const form = toVoucherForm(before);
    const locks = lineLocks(form.lines, before, [{ ledger: "Freight", reason: "GST." }]);
    expect(locks[0]).toMatchObject({ intact: true, reason: "GST." });
    expect(locks[1]).toBeNull();
  });

  test("can be put back when the proposal changed them", () => {
    const form = toVoucherForm(before);
    form.lines[0]!.debit = "12.00";
    const lock = lineLocks(form.lines, before, [{ ledger: "Freight" }])[0]!;
    expect(lock.intact).toBe(false);
    expect(lock.original.debit).toBe("10.00");
    expect(lock.reason).toContain("GST");
  });
});
