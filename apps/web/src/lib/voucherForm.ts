/** The editable form of a voucher. Amounts stay as typed text and are added up in whole paise. */
import {
  type BankDetails,
  type BillType,
  paiseToDecimal,
  parseMoney,
  type Voucher,
  type VoucherInput,
  VoucherInputSchema,
  type VoucherType,
} from "@otm/shared";

import { isIsoDate } from "./dates.ts";

export interface BillForm {
  type: BillType;
  name: string;
  dueDate: string;
  amount: string;
}

export interface BankForm {
  transactionType: BankDetails["transactionType"];
  instrumentNumber: string;
  instrumentDate: string;
  bankName: string;
}

export interface LineForm {
  key: number;
  ledger: string;
  debit: string;
  credit: string;
  bank: BankForm | null;
  bills: BillForm[];
}

export interface VoucherForm {
  type: VoucherType;
  date: string;
  narration: string;
  voucherNumber: string;
  reference: string;
  lines: LineForm[];
}

let nextKey = 1;

export function blankLine(): LineForm {
  return { key: nextKey++, ledger: "", debit: "", credit: "", bank: null, bills: [] };
}

export function toVoucherForm(voucher: Voucher): VoucherForm {
  return {
    type: voucher.type,
    date: voucher.date,
    narration: voucher.narration ?? "",
    voucherNumber: voucher.voucherNumber ?? "",
    reference: voucher.reference ?? "",
    lines: voucher.lines.map((line) => ({
      key: nextKey++,
      ledger: line.ledger,
      debit: line.side === "debit" ? paiseToDecimal(line.amountPaise) : "",
      credit: line.side === "credit" ? paiseToDecimal(line.amountPaise) : "",
      bank: line.bank
        ? {
            transactionType: line.bank.transactionType,
            instrumentNumber: line.bank.instrumentNumber ?? "",
            instrumentDate: line.bank.instrumentDate ?? "",
            bankName: line.bank.bankName ?? "",
          }
        : null,
      bills: (line.bills ?? []).map((bill) => ({
        type: bill.type,
        name: bill.name ?? "",
        dueDate: bill.dueDate ?? "",
        amount: paiseToDecimal(bill.amountPaise),
      })),
    })),
  };
}

/** Typed text as paise, or `null` when it is empty or not yet a valid amount above zero. */
export function amountPaise(text: string): number | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  return result.ok && result.paise > 0 ? result.paise : null;
}

/** What is wrong with one amount box, or `null`. An empty box is not an error here. */
export function amountError(text: string): string | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  if (!result.ok) return result.error;
  return result.paise > 0 ? null : "The amount must be more than zero.";
}

export interface Totals {
  debitPaise: number;
  creditPaise: number;
  /** Always zero or more. */
  differencePaise: number;
  /** The side that is short, when the two differ. */
  short: "debit" | "credit" | null;
}

export function totals(form: VoucherForm): Totals {
  let debitPaise = 0;
  let creditPaise = 0;
  for (const line of form.lines) {
    debitPaise += amountPaise(line.debit) ?? 0;
    creditPaise += amountPaise(line.credit) ?? 0;
  }
  const short = debitPaise === creditPaise ? null : debitPaise < creditPaise ? "debit" : "credit";
  return { debitPaise, creditPaise, differencePaise: Math.abs(debitPaise - creditPaise), short };
}

const optional = (text: string): string | undefined => text.trim() || undefined;

export type FormResult<T> = { ok: true; input: T } | { ok: false; errors: string[] };

export function toVoucherInput(form: VoucherForm): FormResult<VoucherInput> {
  const errors: string[] = [];
  if (!form.date) errors.push("Choose the date.");
  else if (!isIsoDate(form.date)) errors.push("The date is not a valid date.");
  form.lines.forEach((line, index) => {
    const at = `Line ${index + 1}`;
    if (!line.ledger.trim()) errors.push(`${at}: enter the ledger name.`);
    const filled = [line.debit, line.credit].filter((text) => text.trim() !== "");
    const others = [line.bank?.instrumentDate, ...line.bills.map((bill) => bill.dueDate)];
    if (others.some((date) => date && !isIsoDate(date))) {
      errors.push(`${at}: one of the dates is not a valid date.`);
    }
    if (filled.length !== 1) errors.push(`${at}: enter either a debit or a credit amount.`);
    for (const text of filled) {
      const error = amountError(text);
      if (error) errors.push(`${at}: ${error}`);
    }
    for (const bill of line.bills) {
      if (amountPaise(bill.amount) === null) errors.push(`${at}: enter each bill amount.`);
      if (bill.type !== "on_account" && !bill.name.trim()) {
        errors.push(`${at}: give the bill number or name.`);
      }
    }
  });
  if (errors.length > 0) return { ok: false, errors };

  const input: VoucherInput = {
    type: form.type,
    date: form.date,
    narration: optional(form.narration),
    voucherNumber: optional(form.voucherNumber),
    reference: optional(form.reference),
    lines: form.lines.map((line) => ({
      ledger: line.ledger.trim(),
      ...(line.debit.trim() ? { debit: line.debit.trim() } : { credit: line.credit.trim() }),
      bank: line.bank
        ? {
            transactionType: line.bank.transactionType,
            instrumentNumber: optional(line.bank.instrumentNumber),
            instrumentDate: optional(line.bank.instrumentDate),
            bankName: optional(line.bank.bankName),
          }
        : undefined,
      bills: line.bills.length
        ? line.bills.map((bill) => ({
            type: bill.type,
            name: optional(bill.name),
            dueDate: optional(bill.dueDate),
            amount: bill.amount.trim(),
          }))
        : undefined,
    })),
  };
  const parsed = VoucherInputSchema.safeParse(input);
  if (parsed.success) return { ok: true, input };
  return { ok: false, errors: [...new Set(parsed.error.issues.map((issue) => issue.message))] };
}
