/** Results of this package. Entry types that are written come from `@otm/shared`. */
import type { BankDetails, BillReference, Paise, Side, TallyResult, Voucher } from "@otm/shared";

import type { Amount } from "./values.ts";

export interface CompanyInfo {
  name: string;
  guid: string;
  booksFrom: string;
  /** Date of the newest entry; empty for a company without entries. */
  lastEntry: string;
}

export interface TallyStatus {
  companies: CompanyInfo[];
}

export interface LedgerInfo {
  name: string;
  aliases: string[];
  group: string;
  tallyId: string;
  masterId: number;
  alterId: number;
  /** At the start and end of the period Tally is showing. */
  opening: Amount;
  closing: Amount;
}

export interface GroupInfo {
  name: string;
  /** Empty for a primary group. */
  parent: string;
  tallyId: string;
  isRevenue: boolean;
  isDebitNature: boolean;
}

export interface VoucherTypeInfo {
  name: string;
  parent: string;
  automaticNumbering: boolean;
}

export type MasterKind = "ledger" | "group" | "voucherType";

export interface MasterMatch {
  kind: MasterKind;
  name: string;
  /** Group of a ledger, parent of a group or voucher type. */
  parent: string;
  /** 1 is an exact match. */
  score: number;
}

export interface TrialBalanceRow {
  ledger: string;
  group: string;
  opening: Amount;
  closing: Amount;
}

export interface TrialBalance {
  from: string;
  to: string;
  rows: TrialBalanceRow[];
  totalDebitPaise: Paise;
  totalCreditPaise: Paise;
  /**
   * Debits less credits. Not zero when opening balances do not tally, or when stock is kept in
   * inventory rather than in a ledger.
   */
  differencePaise: Paise;
}

export interface ReportLine {
  name: string;
  /** `main` lines add up to the report; `sub` lines are the parts of the main line above. */
  level: "main" | "sub";
  amount: Amount;
}

export interface Report {
  from: string;
  to: string;
  lines: ReportLine[];
}

export interface VoucherLineDetail {
  ledger: string;
  side: Side;
  amountPaise: Paise;
  bank?: BankDetails;
  bills?: BillReference[];
}

export interface VoucherSummary {
  tallyId: string;
  masterId: number;
  /** Goes up every time the entry is changed. */
  alterId: number;
  date: string;
  voucherTypeName: string;
  voucherNumber: string;
  party: string;
  narration: string;
  reference: string;
  cancelled: boolean;
  optional: boolean;
  /** The debit total, which equals the credit total. */
  totalPaise: Paise;
  lines: { ledger: string; side: Side; amountPaise: Paise }[];
}

export interface VoucherDetail extends Omit<VoucherSummary, "lines"> {
  /** Set when an app gave the entry its own identifier; `otm-…` for entries made here. */
  remoteId: string;
  lines: VoucherLineDetail[];
  /** The entry in the shared form, or `null` when that form cannot hold all of it. */
  voucher: Voucher | null;
  /** Why it cannot. An entry with anything here must not be altered. */
  unsupported: string[];
}

export interface VoucherSearch {
  from: string;
  to: string;
  voucherType?: string;
  /** Ledger name, exact apart from capitals. */
  ledger?: string;
  minPaise?: Paise;
  maxPaise?: Paise;
  /** Looked for in narration, number, reference and ledger names. */
  text?: string;
  /** Default 50. */
  limit?: number;
  offset?: number;
}

export interface VoucherSearchResult {
  vouchers: VoucherSummary[];
  /** Matches before `limit`. */
  total: number;
  totalPaise: Paise;
}

export interface StatementEntry {
  tallyId: string;
  date: string;
  voucherTypeName: string;
  voucherNumber: string;
  /** The other ledgers in the voucher. */
  against: string[];
  narration: string;
  side: Side;
  amountPaise: Paise;
  balance: Amount;
}

export interface LedgerStatement {
  ledger: string;
  from: string;
  to: string;
  opening: Amount;
  entries: StatementEntry[];
  totalDebitPaise: Paise;
  totalCreditPaise: Paise;
  closing: Amount;
  /** Whether Tally's own closing balance agrees; `null` when Tally cannot show it for `to`. */
  matchesTally: boolean | null;
}

export type AgeBucket = "notDue" | "days1to30" | "days31to60" | "days61to90" | "over90";

export interface OutstandingBill {
  party: string;
  name: string;
  billDate: string;
  dueDate: string;
  overdueDays: number;
  bucket: AgeBucket;
  /** A side opposite to the report's nature is an advance or a credit note. */
  side: Side;
  amountPaise: Paise;
}

export interface Outstanding {
  kind: "receivable" | "payable";
  asOf: string;
  bills: OutstandingBill[];
  /** Net of the bills, counted positive on the report's side. */
  totalPaise: Paise;
  buckets: Record<AgeBucket, Paise>;
  /** Party balances that are not held against any bill, on the same sign rule. */
  unbilled: { party: string; amountPaise: Paise }[];
}

/** A successful write, read back from Tally. */
export interface WriteResult extends TallyResult {
  ok: true;
  tallyId: string;
  masterId: number;
  alterId: number;
  /** A create found the same request already posted, so nothing was sent. */
  alreadyPosted: boolean;
}

export interface VoucherWriteResult extends WriteResult {
  voucherNumber: string;
  saved: VoucherDetail;
}

export interface LedgerWriteResult extends WriteResult {
  name: string;
}
