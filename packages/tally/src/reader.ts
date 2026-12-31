/** Everything that only reads from Tally. */
import { TallyError } from "./errors.ts";
import { rank } from "./fuzzy.ts";
import {
  collectionItems,
  dueDate,
  groupInfo,
  ledgerInfo,
  reportLines,
  voucherDetail,
  voucherSummary,
} from "./parse.ts";
import { collectionRequest, periodRequest, reportRequest } from "./requests.ts";
import { TallyTransport, type TransportOptions } from "./transport.ts";
import type {
  AgeBucket,
  GroupInfo,
  LedgerInfo,
  LedgerStatement,
  MasterKind,
  MasterMatch,
  Outstanding,
  OutstandingBill,
  Report,
  StatementEntry,
  TallyStatus,
  TrialBalance,
  VoucherDetail,
  VoucherSearch,
  VoucherSearchResult,
  VoucherSummary,
  VoucherTypeInfo,
} from "./types.ts";
import { compactDate, daysBetween, isoDate, signedPaise, toAmount } from "./values.ts";
import { childText, descendants, parseXml, tdlString } from "./xml.ts";

export interface Period {
  from: string;
  to: string;
}

/** Later than any entry, and a day Education mode accepts. */
const END_OF_TIME = "2099-12-31";
const SUMMARY_FIELDS =
  "DATE,GUID,MASTERID,ALTERID,VOUCHERTYPENAME,VOUCHERNUMBER,PARTYLEDGERNAME,NARRATION,REFERENCE," +
  "ISCANCELLED,ISOPTIONAL,ALLLEDGERENTRIES.LEDGERNAME,ALLLEDGERENTRIES.AMOUNT";
const FULL_FIELDS = "*,ALLLEDGERENTRIES.*,ALLINVENTORYENTRIES.*";
const LEDGER_FIELDS = "NAME,PARENT,GUID,MASTERID,ALTERID,OPENINGBALANCE,CLOSINGBALANCE";
const TALLY_ID = /^[0-9a-fA-F-]{8,80}$/;
export const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** The identifier stored in Tally with an entry made from the request `requestId`. */
export function remoteIdFor(requestId: string): string {
  if (!REQUEST_ID.test(requestId)) {
    throw new TallyError("invalid", "A request id is 8 to 64 letters, digits or hyphens.");
  }
  return `otm-${requestId}`;
}

const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;
function nextMonthStart(date: string): string {
  const [year = 0, month = 0] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/**
 * How to find one voucher. `date` is where to look first: Tally takes seconds to search all years
 * of a large company and milliseconds to search one month.
 */
export type VoucherRef = ({ tallyId: string } | { requestId: string }) & { date?: string };

export class TallyReader {
  readonly transport: TallyTransport;

  constructor(options: TransportOptions | TallyTransport = {}) {
    this.transport = options instanceof TallyTransport ? options : new TallyTransport(options);
  }

  async status(): Promise<TallyStatus> {
    const xml = await this.transport.send(
      collectionRequest({ type: "Company", fetch: "NAME,GUID,BOOKSFROM,ENDINGAT" }),
    );
    return {
      companies: collectionItems(xml, "COMPANY").map((node) => ({
        name: node.attrs.NAME ?? childText(node, "NAME"),
        guid: childText(node, "GUID"),
        booksFrom: isoDate(childText(node, "BOOKSFROM")),
        lastEntry: isoDate(childText(node, "ENDINGAT")),
      })),
    };
  }

  /** Throws unless this company is open in Tally. */
  async requireCompany(company: string): Promise<TallyStatus["companies"][number]> {
    const { companies } = await this.status();
    const found = companies.find((c) => c.name === company);
    if (found) return found;
    if (companies.length === 0) {
      throw new TallyError("no_company_open", "No company is open in Tally. Open one and retry.");
    }
    throw new TallyError("company_not_open", `The company "${company}" is not open in Tally.`);
  }

  /**
   * Throws if Tally will not use these dates. Education mode silently ignores any day other than
   * the 1st, 2nd and 31st.
   */
  async requireDates(company: string, period: Period): Promise<void> {
    const xml = await this.transport.send(periodRequest({ company, ...period }));
    const row = descendants(parseXml(xml), "ROW")[0];
    if (!row) throw new TallyError("tally_exception", "Tally did not report its period.");
    const applied =
      childText(row, "FROMDATE") === compactDate(period.from) &&
      childText(row, "TODATE") === compactDate(period.to);
    if (applied) return;
    throw new TallyError(
      "invalid",
      childText(row, "EDUCATION") === "Yes"
        ? "This Tally is in Education mode, which accepts only the 1st, 2nd and 31st of a month."
        : `Tally would not use the dates ${period.from} to ${period.to}.`,
    );
  }

  /** Ledgers with balances for `period`; without one, for the period Tally is showing. */
  async ledgers(company: string, period?: Period): Promise<LedgerInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({ type: "Ledger", fetch: LEDGER_FIELDS, company, ...period }),
    );
    return collectionItems(xml, "LEDGER").map(ledgerInfo);
  }

  async groups(company: string): Promise<GroupInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({
        type: "Group",
        fetch: "NAME,PARENT,GUID,ISREVENUE,ISDEEMEDPOSITIVE",
        company,
      }),
    );
    return collectionItems(xml, "GROUP").map(groupInfo);
  }

  async voucherTypes(company: string): Promise<VoucherTypeInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({ type: "VoucherType", fetch: "NAME,PARENT,NUMBERINGMETHOD", company }),
    );
    return collectionItems(xml, "VOUCHERTYPE").map((node) => ({
      name: node.attrs.NAME ?? "",
      parent: childText(node, "PARENT"),
      automaticNumbering: childText(node, "NUMBERINGMETHOD").startsWith("Automatic"),
    }));
  }

  /** Best matches first. */
  async findMaster(
    company: string,
    query: string,
    options: { kinds?: MasterKind[]; limit?: number } = {},
  ): Promise<MasterMatch[]> {
    const kinds = options.kinds ?? ["ledger", "group", "voucherType"];
    const all: { kind: MasterKind; name: string; parent: string; names: string[] }[] = [];
    if (kinds.includes("ledger")) {
      for (const l of await this.ledgers(company)) {
        all.push({ kind: "ledger", name: l.name, parent: l.group, names: [l.name, ...l.aliases] });
      }
    }
    if (kinds.includes("group")) {
      for (const g of await this.groups(company)) {
        all.push({ kind: "group", name: g.name, parent: g.parent, names: [g.name] });
      }
    }
    if (kinds.includes("voucherType")) {
      for (const v of await this.voucherTypes(company)) {
        all.push({ kind: "voucherType", name: v.name, parent: v.parent, names: [v.name] });
      }
    }
    return rank(query, all, (m) => m.names, options.limit).map(({ item, score }) => ({
      kind: item.kind,
      name: item.name,
      parent: item.parent,
      score,
    }));
  }

  async trialBalance(company: string, period: Period): Promise<TrialBalance> {
    await this.requireCompany(company);
    await this.requireDates(company, period);
    const rows = (await this.ledgers(company, period))
      .map((l) => ({
        ledger: l.name,
        group: l.group,
        opening: l.opening,
        // The reserved Profit & Loss ledger's "closing" includes the profit itself, which the
        // income and expense ledgers already show.
        closing: l.group === "" ? l.opening : l.closing,
      }))
      .filter((r) => r.opening.amountPaise !== 0 || r.closing.amountPaise !== 0);
    let totalDebitPaise = 0;
    let totalCreditPaise = 0;
    for (const { closing } of rows) {
      if (closing.side === "debit") totalDebitPaise += closing.amountPaise;
      else totalCreditPaise += closing.amountPaise;
    }
    return {
      ...period,
      rows,
      totalDebitPaise,
      totalCreditPaise,
      differencePaise: totalDebitPaise - totalCreditPaise,
    };
  }

  /** Tally's own Profit and Loss report. */
  profitAndLoss(company: string, period: Period): Promise<Report> {
    return this.#report("Profit and Loss", company, period);
  }

  /** Tally's own Balance Sheet. */
  balanceSheet(company: string, period: Period): Promise<Report> {
    return this.#report("Balance Sheet", company, period);
  }

  async #report(name: string, company: string, period: Period): Promise<Report> {
    await this.requireCompany(company);
    await this.requireDates(company, period);
    const xml = await this.transport.send(reportRequest(name, { company, ...period }));
    return { ...period, lines: reportLines(xml) };
  }

  /** Vouchers dated `from` to `to`, oldest first. */
  async #vouchers(
    company: string,
    period: Period,
    fields: string,
    extra?: string,
  ): Promise<VoucherSummary[]> {
    const date = '$$PyrlYYYYMMDDFormat:$Date:""';
    const range = `${date} >= "${compactDate(period.from)}" AND ${date} <= "${compactDate(period.to)}"`;
    const xml = await this.transport.send(
      collectionRequest({
        type: "Voucher",
        fetch: fields,
        company,
        // Whole months, because Education mode ignores other days. The filter does the rest.
        from: monthStart(period.from),
        to: nextMonthStart(period.to),
        filter: extra === undefined ? range : `${range} AND ${extra}`,
      }),
    );
    return collectionItems(xml, "VOUCHER")
      .map(voucherSummary)
      .filter((v) => v.date >= period.from && v.date <= period.to)
      .toSorted((a, b) => a.date.localeCompare(b.date) || a.masterId - b.masterId);
  }

  async searchVouchers(company: string, search: VoucherSearch): Promise<VoucherSearchResult> {
    await this.requireCompany(company);
    const { voucherType, ledger, text, minPaise, maxPaise } = search;
    const wantedLedger = ledger === undefined ? undefined : loose(ledger);
    const wantedText = text?.toLowerCase();
    const found = (
      await this.#vouchers(
        company,
        { from: search.from, to: search.to },
        SUMMARY_FIELDS,
        voucherType === undefined ? undefined : `$VoucherTypeName = ${tdlString(voucherType)}`,
      )
    ).filter(
      (v) =>
        (minPaise === undefined || v.totalPaise >= minPaise) &&
        (maxPaise === undefined || v.totalPaise <= maxPaise) &&
        (wantedLedger === undefined || v.lines.some((l) => loose(l.ledger) === wantedLedger)) &&
        (wantedText === undefined ||
          [v.narration, v.voucherNumber, v.reference, ...v.lines.map((l) => l.ledger)].some((s) =>
            s.toLowerCase().includes(wantedText),
          )),
    );
    const offset = search.offset ?? 0;
    return {
      vouchers: found.slice(offset, offset + (search.limit ?? 50)),
      total: found.length,
      totalPaise: found.reduce((sum, v) => sum + v.totalPaise, 0),
    };
  }

  /** One voucher in full, or `null` if there is none. */
  async getVoucher(company: string, ref: VoucherRef): Promise<VoucherDetail | null> {
    const { booksFrom, lastEntry } = await this.requireCompany(company);
    let filter: string;
    if ("tallyId" in ref) {
      if (!TALLY_ID.test(ref.tallyId)) {
        throw new TallyError("invalid", "That is not a Tally entry identifier.");
      }
      filter = `$Guid = "${ref.tallyId}"`;
    } else {
      filter = `$RemoteGUID = "${remoteIdFor(ref.requestId)}"`;
    }
    // The month of the hint, then the last year of entries, then everything.
    const periods: Period[] = [];
    if (ref.date) periods.push({ from: monthStart(ref.date), to: nextMonthStart(ref.date) });
    if (lastEntry) {
      const yearBefore = `${Number(lastEntry.slice(0, 4)) - 1}${lastEntry.slice(4, 7)}-01`;
      periods.push({ from: yearBefore, to: END_OF_TIME });
    }
    periods.push({ from: monthStart(booksFrom), to: END_OF_TIME });
    for (const period of periods) {
      const found = await this.findIn(company, period, filter);
      if (found) return found;
    }
    return null;
  }

  protected async findIn(
    company: string,
    period: Period,
    filter: string,
  ): Promise<VoucherDetail | null> {
    const xml = await this.transport.send(
      collectionRequest({ type: "Voucher", fetch: FULL_FIELDS, company, ...period, filter }),
    );
    const found = collectionItems(xml, "VOUCHER");
    if (found.length > 1) {
      throw new TallyError("tally_exception", "Tally holds more than one entry with that id.");
    }
    return found[0] ? voucherDetail(found[0]) : null;
  }

  async ledgerStatement(
    company: string,
    query: Period & { ledger: string },
  ): Promise<LedgerStatement> {
    const start = monthStart(query.from);
    const ledgers = await this.ledgers(company, { from: start, to: nextMonthStart(query.to) });
    const ledger = findLedger(ledgers, query.ledger);
    if (!ledger) throw this.unknownLedger(query.ledger, ledgers);

    const types = await this.voucherTypes(company);
    const offBooks = new Set(
      types
        .filter((t) => t.parent === "Memorandum" || t.parent === "Reversing Journal")
        .map((t) => t.name),
    );
    const vouchers = await this.#vouchers(company, { from: start, to: query.to }, SUMMARY_FIELDS);

    const signed = (l: { side: string; amountPaise: number }): number =>
      l.side === "debit" ? -l.amountPaise : l.amountPaise;
    let balance = signed(ledger.opening);
    let opening = balance;
    const entries: StatementEntry[] = [];
    let totalDebitPaise = 0;
    let totalCreditPaise = 0;
    for (const v of vouchers) {
      if (v.cancelled || v.optional || offBooks.has(v.voucherTypeName)) continue;
      const own = v.lines.filter((l) => l.ledger === ledger.name);
      if (own.length === 0) continue;
      const amount = own.reduce((sum, l) => sum + signed(l), 0);
      balance += amount;
      if (v.date < query.from) {
        opening = balance;
        continue;
      }
      if (amount < 0) totalDebitPaise -= amount;
      else totalCreditPaise += amount;
      const { side, amountPaise } = toAmount(amount);
      entries.push({
        tallyId: v.tallyId,
        date: v.date,
        voucherTypeName: v.voucherTypeName,
        voucherNumber: v.voucherNumber,
        against: v.lines.filter((l) => l.ledger !== ledger.name).map((l) => l.ledger),
        narration: v.narration,
        side,
        amountPaise,
        balance: toAmount(balance),
      });
    }
    return {
      ledger: ledger.name,
      from: query.from,
      to: query.to,
      opening: toAmount(opening),
      entries,
      totalDebitPaise,
      totalCreditPaise,
      closing: toAmount(balance),
      matchesTally:
        ledger.group === ""
          ? null
          : await this.#agrees(company, ledger.name, { from: start, to: query.to }, balance),
    };
  }

  async #agrees(
    company: string,
    ledger: string,
    period: Period,
    balance: number,
  ): Promise<boolean | null> {
    try {
      await this.requireDates(company, period);
    } catch (error) {
      if (error instanceof TallyError && error.code === "invalid") return null;
      throw error;
    }
    const found = (await this.ledgers(company, period)).find((l) => l.name === ledger);
    if (!found) return null;
    const { side, amountPaise } = found.closing;
    return balance === (side === "debit" ? -amountPaise : amountPaise);
  }

  protected unknownLedger(name: string, ledgers: readonly LedgerInfo[]): TallyError {
    const near = rank(name, ledgers, (l) => [l.name, ...l.aliases], 3).map(
      (r) => `"${r.item.name}"`,
    );
    const hint = near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
    return new TallyError("not_found", `There is no ledger "${name}".${hint}`);
  }

  async outstanding(
    company: string,
    kind: "receivable" | "payable",
    asOf: string,
  ): Promise<Outstanding> {
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const period = { from: monthStart(booksFrom), to: asOf };
    await this.requireDates(company, period);

    const parents = new Map((await this.groups(company)).map((g) => [g.name, g.parent]));
    const root = kind === "receivable" ? "Sundry Debtors" : "Sundry Creditors";
    const isUnder = (group: string): boolean => {
      for (let g = group, depth = 0; g !== "" && depth < 50; g = parents.get(g) ?? "", depth++) {
        if (g === root) return true;
      }
      return false;
    };
    const parties = new Map(
      (await this.ledgers(company, period)).filter((l) => isUnder(l.group)).map((l) => [l.name, l]),
    );
    const xml = await this.transport.send(
      collectionRequest({
        type: "Bill",
        fetch: "NAME,PARENT,BILLDATE,BILLCREDITPERIOD,CLOSINGBALANCE",
        company,
        ...period,
      }),
    );

    // Positive means owed to us for receivables, owed by us for payables.
    const sign = kind === "receivable" ? -1 : 1;
    const buckets: Record<AgeBucket, number> = {
      notDue: 0,
      days1to30: 0,
      days31to60: 0,
      days61to90: 0,
      over90: 0,
    };
    const billed = new Map<string, number>();
    const bills: OutstandingBill[] = [];
    let totalPaise = 0;
    for (const node of collectionItems(xml, "BILL")) {
      const party = childText(node, "PARENT");
      const closing = signedPaise(childText(node, "CLOSINGBALANCE"));
      const billDate = isoDate(childText(node, "BILLDATE"));
      if (!parties.has(party) || closing === 0 || billDate > asOf) continue;
      const due = dueDate(childText(node, "BILLCREDITPERIOD"), billDate) || billDate;
      const overdueDays = Math.max(0, daysBetween(due, asOf));
      const bucket = ageBucket(overdueDays);
      billed.set(party, (billed.get(party) ?? 0) + closing);
      totalPaise += sign * closing;
      buckets[bucket] += sign * closing;
      bills.push({
        party,
        name: node.attrs.NAME ?? childText(node, "NAME"),
        billDate,
        dueDate: due,
        overdueDays,
        bucket,
        ...toAmount(closing),
      });
    }
    const unbilled: Outstanding["unbilled"] = [];
    for (const [party, ledger] of parties) {
      const { side, amountPaise } = ledger.closing;
      const rest = (side === "debit" ? -amountPaise : amountPaise) - (billed.get(party) ?? 0);
      if (rest !== 0) unbilled.push({ party, amountPaise: sign * rest });
    }
    bills.sort((a, b) => b.overdueDays - a.overdueDays || a.party.localeCompare(b.party));
    return { kind, asOf, bills, totalPaise, buckets, unbilled };
  }
}

const loose = (name: string): string => name.trim().toLowerCase();

/**
 * A ledger by name or alias, ignoring capitals. Names that differ only in surrounding spaces are
 * real in old books, so an exact match wins and a loose one must be the only one.
 */
export function findLedger(ledgers: readonly LedgerInfo[], name: string): LedgerInfo | undefined {
  const exact = name.toLowerCase();
  const only = (found: LedgerInfo[]): LedgerInfo | undefined =>
    found.length === 1 ? found[0] : undefined;
  return (
    ledgers.find((l) => l.name.toLowerCase() === exact) ??
    ledgers.find((l) => l.name.toLowerCase() === loose(name)) ??
    only(ledgers.filter((l) => loose(l.name) === loose(name))) ??
    ledgers.find((l) => l.aliases.some((a) => loose(a) === loose(name)))
  );
}

function ageBucket(days: number): AgeBucket {
  if (days <= 0) return "notDue";
  if (days <= 30) return "days1to30";
  if (days <= 60) return "days31to60";
  if (days <= 90) return "days61to90";
  return "over90";
}
