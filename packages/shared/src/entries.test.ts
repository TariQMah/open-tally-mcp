import { describe, expect, test } from "bun:test";

import {
  allowedTransitions,
  ApproveRequestSchema,
  canTransition,
  checkBalance,
  DraftEditRequestSchema,
  DraftSchema,
  DraftStatusSchema,
  LedgerInputSchema,
  LogDeleteRequestSchema,
  SessionRequestSchema,
  VoucherInputSchema,
  VoucherSchema,
} from "./index.ts";

const payment = {
  type: "payment",
  date: "2027-04-01",
  lines: [
    { ledger: "Rent", debit: "1,000" },
    { ledger: "Cash", credit: 1000 },
  ],
};

const issues = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message).join(" ") ?? "";

describe("voucher", () => {
  test("input becomes paise with a side, and the stored form accepts it", () => {
    const voucher = VoucherInputSchema.parse(payment);
    expect(voucher.lines).toEqual([
      { ledger: "Rent", side: "debit", amountPaise: 100000 },
      { ledger: "Cash", side: "credit", amountPaise: 100000 },
    ]);
    expect(VoucherSchema.parse(voucher)).toEqual(voucher);
  });

  test("explains an imbalance", () => {
    const result = VoucherInputSchema.safeParse({
      ...payment,
      lines: [payment.lines[0], { ledger: "Cash", credit: "900" }],
    });
    expect(issues(result)).toContain("differ by ₹100.00. Add ₹100.00 on the credit side");
    expect(checkBalance([{ side: "credit", amountPaise: 5 }]).message).toContain("debit side");
  });

  test.each([
    { ledger: "Cash" },
    { ledger: "Cash", debit: "1", credit: "1" },
    { ledger: "Cash", credit: "-1000" },
  ])("rejects the line %p", (line) => {
    const lines = [payment.lines[0], line];
    expect(VoucherInputSchema.safeParse({ ...payment, lines }).success).toBe(false);
  });

  test("rejects a date that does not exist", () => {
    expect(VoucherInputSchema.safeParse({ ...payment, date: "2027-02-30" }).success).toBe(false);
  });

  test("bill references must add up to the line", () => {
    const withBill = (amount: string) => ({
      ...payment,
      lines: [
        { ledger: "Supplier", debit: "1000", bills: [{ type: "against", name: "B1", amount }] },
        payment.lines[1],
      ],
    });
    expect(VoucherInputSchema.safeParse(withBill("1000")).success).toBe(true);
    expect(issues(VoucherInputSchema.safeParse(withBill("999")))).toContain("add up to ₹999.00");
  });
});

describe("ledger", () => {
  test("opening balance and GSTIN", () => {
    const ledger = LedgerInputSchema.parse({
      name: "Test Party",
      group: "Sundry Debtors",
      gstin: "27abcde1234f1z5",
      openingBalance: { amount: "500.25", side: "debit" },
    });
    expect(ledger.gstin).toBe("27ABCDE1234F1Z5");
    expect(ledger.openingBalance).toEqual({ amountPaise: 50025, side: "debit" });
    const negative = { name: "A", group: "B", openingBalance: { amount: "-1", side: "debit" } };
    expect(LedgerInputSchema.safeParse(negative).success).toBe(false);
  });
});

describe("draft", () => {
  const draft = {
    id: "d1",
    company: "Test Co",
    operation: "create",
    target: "voucher",
    targetId: null,
    before: null,
    after: VoucherInputSchema.parse(payment),
    status: "draft",
    revision: 1,
    originClient: "test",
    createdAt: "2027-01-01T10:00:00Z",
    updatedAt: "2027-01-01T10:00:00Z",
    validationMessages: [],
    tallyResult: null,
  };

  test("before and after must match the operation", () => {
    expect(DraftSchema.safeParse(draft).success).toBe(true);
    expect(DraftSchema.safeParse({ ...draft, operation: "delete" }).success).toBe(false);
  });

  test("an edit request is parsed to paise", () => {
    const request = DraftEditRequestSchema.parse({
      target: "voucher",
      revision: 1,
      after: payment,
    });
    expect(request.after).toEqual(VoucherInputSchema.parse(payment));
  });

  test("editing and approving must name the revision seen", () => {
    expect(DraftEditRequestSchema.safeParse({ target: "voucher", after: payment }).success).toBe(
      false,
    );
    expect(ApproveRequestSchema.safeParse({}).success).toBe(false);
    expect(ApproveRequestSchema.safeParse({ revision: 0 }).success).toBe(false);
    expect(ApproveRequestSchema.safeParse({ revision: 2 }).success).toBe(true);
    expect(DraftSchema.safeParse({ ...draft, revision: 0 }).success).toBe(false);
  });

  test("status transitions", () => {
    expect(canTransition("draft", "approved")).toBe(true);
    expect(canTransition("draft", "posted")).toBe(false);
    expect(canTransition("unknown", "posted")).toBe(true);
    for (const status of ["posted", "rejected", "failed"] as const) {
      expect(allowedTransitions(status)).toEqual([]);
    }
    for (const status of DraftStatusSchema.options) {
      expect(canTransition(status, status)).toBe(false);
    }
  });
});

test("log delete takes exactly one way of choosing", () => {
  expect(LogDeleteRequestSchema.safeParse({ all: true }).success).toBe(true);
  expect(LogDeleteRequestSchema.safeParse({ all: true, ids: ["1"] }).success).toBe(false);
});

test("a sign-in code must be long and URL safe", () => {
  expect(SessionRequestSchema.safeParse({ code: "a".repeat(43) }).success).toBe(true);
  expect(SessionRequestSchema.safeParse({ code: "1234" }).success).toBe(false);
  expect(SessionRequestSchema.safeParse({ code: `${"a".repeat(43)}&x` }).success).toBe(false);
});
