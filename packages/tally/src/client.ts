/**
 * Writing. Tally's import is forgiving in dangerous ways, so every write checks first and reads
 * back afterwards. See docs/tally-notes.md for what was observed.
 */
import {
  LedgerSchema,
  VoucherSchema,
  type Ledger,
  type RegistrationType,
  type Voucher,
  type VoucherLine,
  type VoucherType,
} from "@otm/shared";

import { TallyError } from "./errors.ts";
import { collectionItems, importResult, type ImportResult } from "./parse.ts";
import { findLedger, remoteIdFor, TallyReader } from "./reader.ts";
import { collectionRequest, importRequest } from "./requests.ts";
import type {
  LedgerInfo,
  LedgerWriteResult,
  VoucherDetail,
  VoucherWriteResult,
  WriteResult,
} from "./types.ts";
import { compactDate, namedDate, signedPaise, tallyAmount, toAmount } from "./values.ts";
import { child, children, childText, escapeXml } from "./xml.ts";

const TYPE_NAMES: Record<VoucherType, string> = {
  journal: "Journal",
  payment: "Payment",
  receipt: "Receipt",
  contra: "Contra",
};

const BILL_TYPES = {
  new: "New Ref",
  against: "Agst Ref",
  advance: "Advance",
  on_account: "On Account",
} as const;

const REGISTRATION: Record<RegistrationType, string> = {
  regular: "Regular",
  composition: "Composition",
  unregistered: "Unregistered/Consumer",
  consumer: "Unregistered/Consumer",
  unknown: "Unknown",
};

const tag = (name: string, value: string): string => `<${name}>${escapeXml(value)}</${name}>`;

export interface ChangeOptions {
  /** The `alterId` seen when the change was prepared. A different one now stops the change. */
  expectedAlterId?: number;
  /** The entry's date as last seen. Makes finding it much faster. */
  date?: string;
}

export interface LedgerDetail extends LedgerInfo {
  ledger: Ledger;
}

export class TallyClient extends TallyReader {
  // ---- vouchers ----

  /**
   * Posts a voucher. `requestId` is kept in Tally, so calling again with the same one and the same
   * date never posts twice; after a lost reply, `getVoucher(company, { requestId, date })` tells
   * whether it arrived.
   */
  async createVoucher(
    company: string,
    input: Voucher,
    options: { requestId: string },
  ): Promise<VoucherWriteResult> {
    const voucher = VoucherSchema.parse(input);
    const remoteId = remoteIdFor(options.requestId);
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    // Looks only in the voucher's own month, so that posting stays quick.
    const month = { from: `${voucher.date.slice(0, 7)}-01`, to: nextMonth(voucher.date) };
    const find = () => this.findIn(company, month, `$RemoteGUID = "${remoteId}"`);
    await this.requireCompany(company);
    const existing = await find();
    if (existing) return written(existing, "This entry was already posted.", true);

    const lines = await this.#checkLedgers(company, voucher.lines);
    const type = TYPE_NAMES[voucher.type];
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER VCHTYPE="${type}" ACTION="Create" REMOTEID="${remoteId}" ` +
        'OBJVIEW="Accounting Voucher View">' +
        voucherBody({ ...voucher, lines }) +
        "</VOUCHER>",
    );
    if (result.exceptions > 0) {
      // Tally keeps a failed voucher in its "import exceptions" list. Take it out again.
      await this.#import(
        "Vouchers",
        company,
        `<VOUCHER REMOTEID="${remoteId}" VCHTYPE="${type}" ACTION="Delete">` +
          `${tag("DATE", compactDate(voucher.date))}${tag("VOUCHERTYPENAME", type)}</VOUCHER>`,
      );
    }
    // "Altered" here means a failed attempt with this id was sitting in the exceptions list.
    if (result.errors + result.exceptions > 0 || result.created + result.altered !== 1) {
      throw rejected(result);
    }
    const saved = await find();
    if (!saved) throw unconfirmed();
    confirm(saved, { ...voucher, lines });
    return written(saved, "Posted to Tally.", false);
  }

  /** Replaces a voucher. Refuses one holding anything the shared voucher form cannot keep. */
  async alterVoucher(
    company: string,
    tallyId: string,
    input: Voucher,
    options: ChangeOptions = {},
  ): Promise<VoucherWriteResult> {
    const voucher = VoucherSchema.parse(input);
    const current = await this.#current(company, tallyId, options);
    if (!current.voucher) {
      throw new TallyError(
        "unsupported",
        `This entry cannot be edited here without losing ${current.unsupported.join(", ")}. ` +
          "Change it in Tally.",
      );
    }
    if (current.voucher.type !== voucher.type) {
      throw new TallyError("unsupported", "The voucher type of an entry cannot be changed.");
    }
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    const lines = await this.#checkLedgers(company, voucher.lines, current.lines);
    const next: Voucher = {
      ...voucher,
      lines,
      voucherNumber: voucher.voucherNumber || current.voucherNumber,
    };
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER ${byMasterId(current)} ACTION="Alter" OBJVIEW="Accounting Voucher View">` +
        voucherBody(next) +
        "</VOUCHER>",
    );
    if (result.created > 0) {
      // Tally did not find the entry and made a second one. Remove it.
      await this.#import(
        "Vouchers",
        company,
        `<VOUCHER ${byMasterId({ ...current, date: next.date, masterId: result.lastId })} ` +
          'ACTION="Delete"></VOUCHER>',
      );
      throw new TallyError(
        "changed",
        "The entry was changed in Tally while saving. Nothing was altered.",
      );
    }
    if (result.errors + result.exceptions > 0 || result.altered !== 1) throw rejected(result);
    const saved = await this.getVoucher(company, { tallyId, date: next.date });
    if (!saved) throw unconfirmed();
    confirm(saved, next);
    return written(saved, "Changed in Tally.", false);
  }

  async deleteVoucher(
    company: string,
    tallyId: string,
    options: ChangeOptions = {},
  ): Promise<WriteResult & { deleted: VoucherDetail }> {
    const current = await this.#current(company, tallyId, options);
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER ${byMasterId(current)} ACTION="Delete"></VOUCHER>`,
    );
    if (result.errors + result.exceptions > 0 || result.deleted !== 1) throw rejected(result);
    const month = { from: `${current.date.slice(0, 7)}-01`, to: nextMonth(current.date) };
    if (await this.findIn(company, month, `$Guid = "${current.tallyId}"`)) throw unconfirmed();
    return {
      ok: true,
      message: "Deleted from Tally.",
      tallyId,
      masterId: current.masterId,
      alterId: current.alterId,
      voucherNumber: current.voucherNumber,
      alreadyPosted: false,
      deleted: current,
    };
  }

  async #current(company: string, tallyId: string, options: ChangeOptions): Promise<VoucherDetail> {
    const current = await this.getVoucher(company, {
      tallyId,
      ...(options.date === undefined ? {} : { date: options.date }),
    });
    if (!current) throw new TallyError("not_found", "That entry is no longer in Tally.");
    checkUnchanged(current.alterId, options);
    return current;
  }

  /** Replaces each ledger name with Tally's own spelling, or explains which one is missing. */
  async #checkLedgers(
    company: string,
    lines: VoucherLine[],
    present: readonly { ledger: string }[] = [],
  ): Promise<VoucherLine[]> {
    const ledgers = await this.ledgers(company);
    return lines.map((line) => {
      // The shared form trims names, so keep the exact ledger the entry already uses.
      const kept = present.find(
        (p) => p.ledger.trim().toLowerCase() === line.ledger.trim().toLowerCase(),
      );
      const found = findLedger(ledgers, kept?.ledger ?? line.ledger);
      if (!found) throw this.unknownLedger(line.ledger, ledgers);
      return { ...line, ledger: found.name };
    });
  }

  // ---- ledgers ----

  /** A ledger in the shared form, or `null`. Also answers "did my create arrive?". */
  async getLedger(company: string, name: string): Promise<LedgerDetail | null> {
    const info = findLedger(await this.ledgers(company), name);
    if (!info) return null;
    const xml = await this.transport.send(
      collectionRequest({
        type: "Ledger",
        company,
        fetch:
          "NAME,ISBILLWISEON,BILLCREDITPERIOD,OPENINGBALANCE,LEDMAILINGDETAILS.*," +
          "LEDGSTREGDETAILS.*",
        filter: `$MasterID = ${info.masterId}`,
      }),
    );
    const node = collectionItems(xml, "LEDGER")[0];
    const mailing = children(node, "LEDMAILINGDETAILS.LIST").at(-1);
    const gst = children(node, "LEDGSTREGDETAILS.LIST").at(-1);
    const gstType = childText(gst, "GSTREGISTRATIONTYPE");
    const opening = signedPaise(childText(node, "OPENINGBALANCE"));
    const days = /^(\d+)\s*Days?$/i.exec(childText(node, "BILLCREDITPERIOD"))?.[1];
    const optional = {
      address: children(child(mailing, "ADDRESS.LIST"), "ADDRESS")
        .map((a) => a.text)
        .join("\n"),
      state: childText(mailing, "STATE"),
      country: childText(mailing, "COUNTRY"),
      pincode: childText(mailing, "PINCODE"),
      gstin: childText(gst, "GSTIN"),
      registrationType: Object.entries(REGISTRATION).find(([, v]) => v === gstType)?.[0],
    };
    const raw = {
      name: info.name,
      group: info.group || "Primary",
      billWise: childText(node, "ISBILLWISEON") === "Yes",
      ...(days === undefined ? {} : { creditDays: Number(days) }),
      ...(opening === 0 ? {} : { openingBalance: toAmount(opening) }),
      ...Object.fromEntries(Object.entries(optional).filter(([, v]) => v)),
    };
    // Old entries in Tally can hold a GSTIN or pincode our rules would refuse; leave those out.
    let parsed = LedgerSchema.safeParse(raw);
    if (!parsed.success) {
      const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
      parsed = LedgerSchema.safeParse(
        Object.fromEntries(Object.entries(raw).filter(([k]) => !bad.has(k))),
      );
    }
    if (!parsed.success) {
      throw new TallyError("unsupported", "This ledger holds values that cannot be read here.");
    }
    return { ...info, ledger: parsed.data };
  }

  async createLedger(company: string, input: Ledger): Promise<LedgerWriteResult> {
    const ledger = LedgerSchema.parse(input);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    // Tally would silently change an existing ledger of the same name.
    const existing = findLedger(await this.ledgers(company), ledger.name);
    if (existing) {
      throw new TallyError("already_exists", `The ledger "${existing.name}" already exists.`);
    }
    await this.#requireGroup(company, ledger.group);
    const result = await this.#import(
      "All Masters",
      company,
      ledgerXml("Create", ledger.name, ledger, booksFrom),
    );
    if (result.exceptions > 0) await this.#removeLedger(company, ledger.name);
    if (result.errors + result.exceptions > 0 || result.created !== 1) throw rejected(result);
    return this.#savedLedger(company, ledger.name, "Ledger created in Tally.");
  }

  /** Changes the fields given; others stay. A different `name` renames the ledger. */
  async alterLedger(
    company: string,
    name: string,
    input: Ledger,
    options: ChangeOptions = {},
  ): Promise<LedgerWriteResult> {
    const ledger = LedgerSchema.parse(input);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const ledgers = await this.ledgers(company);
    // Altering a ledger that is not there would create it.
    const current = findLedger(ledgers, name);
    if (!current) throw this.unknownLedger(name, ledgers);
    checkUnchanged(current.alterId, options);
    const clash = findLedger(ledgers, ledger.name);
    if (clash && clash.masterId !== current.masterId) {
      throw new TallyError("already_exists", `The ledger "${clash.name}" already exists.`);
    }
    await this.#requireGroup(company, ledger.group);
    const result = await this.#import(
      "All Masters",
      company,
      ledgerXml("Alter", current.name, ledger, booksFrom),
    );
    if (result.errors + result.exceptions > 0 || result.altered !== 1) throw rejected(result);
    return this.#savedLedger(company, ledger.name, "Ledger changed in Tally.");
  }

  async deleteLedger(
    company: string,
    name: string,
    options: ChangeOptions = {},
  ): Promise<WriteResult> {
    const ledgers = await this.ledgers(company);
    const current = findLedger(ledgers, name);
    if (!current) throw this.unknownLedger(name, ledgers);
    checkUnchanged(current.alterId, options);
    const result = await this.#removeLedger(company, current.name);
    if (result.errors + result.exceptions > 0 || result.deleted !== 1) {
      throw new TallyError(
        "rejected",
        `Tally would not delete "${current.name}": ${result.message || "no reason given"} ` +
          "A ledger with entries cannot be deleted.",
      );
    }
    if (findLedger(await this.ledgers(company), current.name)) throw unconfirmed();
    return {
      ok: true,
      message: "Ledger deleted from Tally.",
      tallyId: current.tallyId,
      masterId: current.masterId,
      alterId: current.alterId,
      alreadyPosted: false,
    };
  }

  /** A master Delete without its NAME.LIST crashed Tally in testing. Never send one without. */
  #removeLedger(company: string, name: string): Promise<ImportResult> {
    return this.#import(
      "All Masters",
      company,
      `<LEDGER NAME="${escapeXml(name)}" ACTION="Delete">` +
        `<NAME.LIST>${tag("NAME", name)}</NAME.LIST></LEDGER>`,
    );
  }

  async #requireGroup(company: string, group: string): Promise<void> {
    const groups = await this.groups(company);
    if (groups.some((g) => g.name.toLowerCase() === group.toLowerCase())) return;
    throw new TallyError("not_found", `There is no group "${group}".`);
  }

  async #savedLedger(company: string, name: string, message: string): Promise<LedgerWriteResult> {
    const saved = findLedger(await this.ledgers(company), name);
    if (!saved) throw unconfirmed();
    const { tallyId, masterId, alterId } = saved;
    return {
      ok: true,
      message,
      name: saved.name,
      tallyId,
      masterId,
      alterId,
      alreadyPosted: false,
    };
  }

  async #import(
    id: "All Masters" | "Vouchers",
    company: string,
    message: string,
  ): Promise<ImportResult> {
    // Checked right before sending: Tally may post to another company if this one was closed.
    await this.requireCompany(company);
    const xml = await this.transport.send(importRequest(id, company, message), { write: true });
    return importResult(xml);
  }
}

function nextMonth(date: string): string {
  const [year = 0, month = 0] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function checkUnchanged(alterId: number, options: ChangeOptions): void {
  if (options.expectedAlterId !== undefined && options.expectedAlterId !== alterId) {
    throw new TallyError("changed", "This entry was changed in Tally in the meantime.");
  }
}

/** The date must be the entry's present one, or Tally makes a new entry instead. */
function byMasterId(v: { date: string; masterId: number; voucherTypeName: string }): string {
  return (
    `DATE="${compactDate(v.date)}" TAGNAME="Master ID" TAGVALUE="${v.masterId}" ` +
    `VCHTYPE="${escapeXml(v.voucherTypeName)}"`
  );
}

function voucherBody(voucher: Voucher): string {
  const date = compactDate(voucher.date);
  const type = TYPE_NAMES[voucher.type];
  const lines = voucher.lines.map((line) => {
    const amount = tallyAmount(line.side, line.amountPaise);
    let bank = "";
    if (line.bank) {
      const { transactionType, instrumentNumber, instrumentDate, bankName } = line.bank;
      const transfer =
        transactionType === "neft" || transactionType === "rtgs" || transactionType === "imps";
      const kind = transfer
        ? "Inter Bank Transfer"
        : { cheque: "Cheque", upi: "UPI", card: "Card", other: "Others" }[transactionType];
      bank =
        "<BANKALLOCATIONS.LIST>" +
        tag("DATE", date) +
        tag("INSTRUMENTDATE", instrumentDate ? compactDate(instrumentDate) : date) +
        tag("TRANSACTIONTYPE", kind) +
        (transfer ? tag("TRANSFERMODE", transactionType.toUpperCase()) : "") +
        tag("INSTRUMENTNUMBER", instrumentNumber ?? "") +
        tag("BANKNAME", bankName ?? "") +
        tag("AMOUNT", amount) +
        "</BANKALLOCATIONS.LIST>";
    }
    const bills = (line.bills ?? []).map(
      (bill) =>
        "<BILLALLOCATIONS.LIST>" +
        (bill.name === undefined ? "" : tag("NAME", bill.name)) +
        tag("BILLTYPE", BILL_TYPES[bill.type]) +
        (bill.dueDate ? tag("BILLCREDITPERIOD", namedDate(bill.dueDate)) : "") +
        tag("AMOUNT", tallyAmount(line.side, bill.amountPaise)) +
        "</BILLALLOCATIONS.LIST>",
    );
    return (
      "<ALLLEDGERENTRIES.LIST>" +
      tag("LEDGERNAME", line.ledger) +
      tag("ISDEEMEDPOSITIVE", line.side === "debit" ? "Yes" : "No") +
      tag("AMOUNT", amount) +
      bank +
      bills.join("") +
      "</ALLLEDGERENTRIES.LIST>"
    );
  });
  return (
    tag("DATE", date) +
    // Otherwise Tally keeps the old effective date when an alter moves the entry.
    tag("EFFECTIVEDATE", date) +
    tag("VOUCHERTYPENAME", type) +
    (voucher.voucherNumber ? tag("VOUCHERNUMBER", voucher.voucherNumber) : "") +
    // Sent even when empty, so an alter can clear them.
    tag("NARRATION", voucher.narration ?? "") +
    tag("REFERENCE", voucher.reference ?? "") +
    tag("PERSISTEDVIEW", "Accounting Voucher View") +
    lines.join("")
  );
}

function ledgerXml(
  action: "Create" | "Alter",
  currentName: string,
  ledger: Ledger,
  booksFrom: string,
): string {
  const from = tag("APPLICABLEFROM", compactDate(booksFrom));
  const { address, state, country, pincode, gstin, registrationType } = ledger;
  let xml =
    `<LEDGER NAME="${escapeXml(currentName)}" ACTION="${action}">` +
    `<NAME.LIST>${tag("NAME", ledger.name)}</NAME.LIST>` +
    // "Primary" is how Tally's own top-level ledger reads back; it is not a group to set.
    tag("PARENT", ledger.group);
  if (ledger.openingBalance) {
    const { side, amountPaise } = ledger.openingBalance;
    xml += tag("OPENINGBALANCE", tallyAmount(side, amountPaise));
  }
  if (ledger.billWise !== undefined) xml += tag("ISBILLWISEON", ledger.billWise ? "Yes" : "No");
  if (ledger.creditDays !== undefined) {
    xml += tag("BILLCREDITPERIOD", `${ledger.creditDays} Days`);
  }
  if ([address, state, country, pincode].some((v) => v !== undefined)) {
    xml +=
      "<LEDMAILINGDETAILS.LIST>" +
      from +
      tag("MAILINGNAME", ledger.name) +
      (address === undefined
        ? ""
        : `<ADDRESS.LIST TYPE="String">${address
            .split(/\r?\n/)
            .map((line) => tag("ADDRESS", line))
            .join("")}</ADDRESS.LIST>`) +
      (state === undefined ? "" : tag("STATE", state)) +
      (country === undefined ? "" : tag("COUNTRY", country)) +
      (pincode === undefined ? "" : tag("PINCODE", pincode)) +
      "</LEDMAILINGDETAILS.LIST>";
  }
  if (gstin !== undefined || registrationType !== undefined) {
    xml +=
      "<LEDGSTREGDETAILS.LIST>" +
      from +
      tag("GSTREGISTRATIONTYPE", REGISTRATION[registrationType ?? "regular"]) +
      (gstin === undefined ? "" : tag("GSTIN", gstin)) +
      "</LEDGSTREGDETAILS.LIST>";
  }
  return `${xml}</LEDGER>`;
}

function written(
  saved: VoucherDetail,
  message: string,
  alreadyPosted: boolean,
): VoucherWriteResult {
  const { tallyId, masterId, alterId, voucherNumber } = saved;
  return { ok: true, message, tallyId, masterId, alterId, voucherNumber, alreadyPosted, saved };
}

function rejected(result: ImportResult): TallyError {
  return new TallyError(
    "rejected",
    result.message
      ? `Tally refused: ${result.message}`
      : "Tally refused the entry without a reason.",
  );
}

function unconfirmed(): TallyError {
  return new TallyError(
    "tally_exception",
    "Tally accepted the change, but it could not be confirmed. Check the entry in Tally.",
    true,
  );
}

/** Compares what Tally now holds with what was asked for. */
function confirm(saved: VoucherDetail, wanted: Voucher): void {
  const key = (lines: { ledger: string; side: string; amountPaise: number }[]): string =>
    lines
      .map((l) => `${l.ledger}\n${l.side}\n${l.amountPaise}`)
      .toSorted()
      .join("\n\n");
  if (saved.date !== wanted.date || key(saved.lines) !== key(wanted.lines)) {
    throw new TallyError(
      "tally_exception",
      "Tally saved the entry differently from what was asked. Check it in Tally.",
      true,
    );
  }
}
