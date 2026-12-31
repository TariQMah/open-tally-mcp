/**
 * Checks a requested change against what Tally holds now. Used when the draft is made, when it is
 * edited and again just before posting. Failures to reach Tally are thrown as `TallyError`.
 */
import {
  checkBalance,
  formatMoney,
  LedgerSchema,
  VoucherSchema,
  type Ledger,
  type LockedLedger,
  type Settings,
  type ValidationMessage,
  type Voucher,
  type VoucherLine,
} from "@otm/shared";
import {
  similarity,
  TallyError,
  type LedgerInfo,
  type TallyClient,
  type VoucherDetail,
} from "@otm/tally";

import type { OwnLedgers } from "../store/own.ts";
import type { ChangeRequest } from "./types.ts";

export interface Inspection {
  messages: ValidationMessage[];
  before: Voucher | Ledger | null;
  after: Voucher | Ledger | null;
  targetId: string | null;
  alterId: number | null;
  entryDate: string | null;
  tallyKey: string | null;
  /** Tally already holds an entry with this date, ledgers and amounts. */
  duplicate: boolean;
  /** Ledgers whose line must stay exactly as it is. */
  locked: LockedLedger[];
}

export interface InspectContext {
  client: TallyClient;
  settings: Settings;
  own: OwnLedgers;
}

export const hasErrors = (messages: readonly ValidationMessage[]): boolean =>
  messages.some((m) => m.level === "error");

const error = (message: string, field?: string): ValidationMessage => ({
  level: "error",
  message,
  ...(field === undefined ? {} : { field }),
});
const warning = (message: string): ValidationMessage => ({ level: "warning", message });

const refuse = (...messages: ValidationMessage[]): Inspection => ({
  messages,
  before: null,
  after: null,
  targetId: null,
  alterId: null,
  entryDate: null,
  tallyKey: null,
  duplicate: false,
  locked: [],
});

const schemaErrors = (
  issues: readonly { message: string; path: readonly PropertyKey[] }[],
): Inspection => refuse(...issues.map((i) => error(i.message, i.path.join("."))));

const OWN_ONLY =
  "The settings allow changing only entries made by this app, and this one was not. " +
  "Change it in Tally.";

export async function inspect(
  context: InspectContext,
  request: ChangeRequest,
): Promise<Inspection> {
  await context.client.requireCompany(request.company);
  return request.target === "voucher"
    ? inspectVoucher(context, request)
    : inspectLedger(context, request);
}

async function inspectVoucher(
  { client, settings }: InspectContext,
  request: Extract<ChangeRequest, { target: "voucher" }>,
): Promise<Inspection> {
  const { company } = request;
  let after: Voucher | null = null;
  if (request.operation !== "delete") {
    const parsed = VoucherSchema.safeParse(request.after);
    if (!parsed.success) return schemaErrors(parsed.error.issues);
    after = parsed.data;
  }

  let current = null;
  if (request.operation !== "create") {
    current = await client.getVoucher(company, {
      tallyId: request.targetId,
      ...(request.date === undefined ? {} : { date: request.date }),
    });
    if (!current) {
      return refuse(
        error("That entry is not in Tally. Search for it again to get its present identifier."),
      );
    }
    if (!current.voucher) {
      return refuse(
        error(
          `This entry cannot be changed here because it has ${current.unsupported.join(", ")}. ` +
            "Change it in Tally.",
        ),
      );
    }
    if (settings.editScope === "own" && !current.remoteId.startsWith("otm-")) {
      return refuse(error(OWN_ONLY));
    }
    if (after && after.type !== current.voucher.type) {
      return refuse(
        error(
          `This is a ${current.voucher.type} voucher and its type cannot be changed. Delete it ` +
            "and create a new one.",
          "type",
        ),
      );
    }
  }

  const messages: ValidationMessage[] = [];
  let duplicate = false;
  if (after) {
    const number = current?.voucher?.voucherNumber;
    if (number !== undefined && after.voucherNumber === undefined) {
      after = { ...after, voucherNumber: number };
    }
    messages.push(...(await checkDate(client, company, after.date)));
    const checked = checkLines(await client.ledgers(company), after.lines, current?.lines ?? []);
    messages.push(...checked.messages);
    after = { ...after, lines: checked.lines };
    if (current) messages.push(...checkLocked(current, after));
    if (!hasErrors(messages)) {
      const found = await duplicates(client, company, after, current?.tallyId);
      duplicate = found.length > 0;
      messages.push(...found);
    }
  }
  return {
    messages,
    before: current?.voucher ?? null,
    after,
    targetId: current?.tallyId ?? null,
    alterId: current?.alterId ?? null,
    entryDate: current?.date ?? null,
    tallyKey: current?.tallyId ?? null,
    duplicate,
    locked: (current?.lockedLedgers ?? []).map((ledger) => ({ ledger: ledger.trim() })),
  };
}

/**
 * Lines holding GST rate details can only be sent back as they are. Matches what the Tally package
 * accepts, so the user hears of it before approving and not after.
 */
function checkLocked(current: VoucherDetail, after: Voucher): ValidationMessage[] {
  const sameDate = current.date === after.date;
  const used = new Set<number>();
  const messages: ValidationMessage[] = [];
  for (const line of current.lines) {
    // Bank and bill details carry dates of their own, which must be rebuilt when the entry moves.
    const movable = sameDate || (!line.bank && !line.bills);
    const match = after.lines.findIndex(
      (l, i) =>
        !used.has(i) &&
        loose(l.ledger) === loose(line.ledger) &&
        Bun.deepEquals({ ...l, ledger: line.ledger }, line, true),
    );
    if (match >= 0) used.add(match);
    if (!current.lockedLedgers.includes(line.ledger) || (match >= 0 && movable)) continue;
    const name = line.ledger.trim();
    messages.push(
      error(
        match >= 0
          ? `The date cannot be changed here: the '${name}' line has GST rate details as well as ` +
              "bank or bill details. You can still change the narration, reference and other " +
              "lines, or move the entry in Tally."
          : `The '${name}' line has GST rate details, which would be lost, so it must stay ` +
              "exactly as it is (ledger, side, amount, bank and bill details). You can still " +
              "change the narration, reference and other lines, or make this change in Tally.",
        match >= 0 ? "date" : "lines",
      ),
    );
  }
  return messages;
}

async function checkDate(
  client: TallyClient,
  company: string,
  date: string,
): Promise<ValidationMessage[]> {
  const { booksFrom } = await client.requireCompany(company);
  if (date < booksFrom) {
    return [error(`The books of this company start on ${booksFrom}. Use a later date.`, "date")];
  }
  try {
    await client.requireDates(company, { from: date, to: date });
  } catch (failure) {
    if (failure instanceof TallyError && failure.code === "invalid") {
      return [error(failure.message, "date")];
    }
    throw failure;
  }
  return [];
}

export const loose = (name: string): string => name.trim().toLowerCase();

/** The ledger meant by `name`: exact, then ignoring outer spaces, then an alias. */
function matchLedger(ledgers: readonly LedgerInfo[], name: string): LedgerInfo | undefined {
  const exact = ledgers.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  const near = ledgers.filter((l) => loose(l.name) === loose(name));
  if (near.length === 1) return near[0];
  return ledgers.find((l) => l.aliases.some((a) => loose(a) === loose(name)));
}

function suggestion(name: string, names: readonly string[]): string {
  const near = names
    .map((candidate) => ({ candidate, score: similarity(name, candidate) }))
    .filter((c) => c.score > 0.3)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => `'${c.candidate}'`);
  return near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
}

function checkLines(
  ledgers: readonly LedgerInfo[],
  lines: readonly VoucherLine[],
  present: readonly { ledger: string }[],
): { lines: VoucherLine[]; messages: ValidationMessage[] } {
  const messages: ValidationMessage[] = [];
  const names = ledgers.map((l) => l.name);
  const checked = lines.map((line, index) => {
    // A ledger the entry already uses is kept as it is.
    const kept = present.find((p) => loose(p.ledger) === loose(line.ledger));
    const found = matchLedger(ledgers, kept?.ledger ?? line.ledger);
    if (found) return { ...line, ledger: found.name.trim() };
    messages.push(
      error(
        `No ledger '${line.ledger}'.${suggestion(line.ledger, names)}`,
        `lines.${index}.ledger`,
      ),
    );
    return line;
  });
  return { lines: checked, messages };
}

export const signature = (
  lines: readonly { ledger: string; side: string; amountPaise: number }[],
): string =>
  lines
    .map((l) => `${loose(l.ledger)}\n${l.side}\n${l.amountPaise}`)
    .toSorted()
    .join("\n\n");

async function duplicates(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ignore: string | undefined,
): Promise<ValidationMessage[]> {
  const { vouchers } = await client.searchVouchers(company, {
    from: voucher.date,
    to: voucher.date,
    limit: 1000,
  });
  const wanted = signature(voucher.lines);
  const matches = vouchers.filter((v) => v.tallyId !== ignore && signature(v.lines) === wanted);
  const [same] = matches;
  if (!same) return [];
  // The number is part of the text, so one more copy makes a new warning.
  const more = matches.length > 1 ? ` There are ${matches.length} such entries.` : "";
  const total = formatMoney(checkBalance(voucher.lines).debitPaise);
  return [
    warning(
      `This may be a duplicate: Tally already has a ${same.voucherTypeName} entry ` +
        `${same.voucherNumber} on ${same.date} with the same ledgers and ₹${total}.${more}`,
    ),
  ];
}

async function inspectLedger(
  { client, settings, own }: InspectContext,
  request: Extract<ChangeRequest, { target: "ledger" }>,
): Promise<Inspection> {
  const { company } = request;
  let input: Ledger | null = null;
  if (request.operation !== "delete") {
    const parsed = LedgerSchema.safeParse(request.after);
    if (!parsed.success) return schemaErrors(parsed.error.issues);
    input = parsed.data;
  }
  const ledgers = await client.ledgers(company);
  const names = ledgers.map((l) => l.name);
  const messages: ValidationMessage[] = [];

  let current = null;
  if (request.operation !== "create") {
    current = await client.getLedger(company, request.targetId);
    if (!current) {
      return refuse(
        error(`No ledger '${request.targetId}'.${suggestion(request.targetId, names)}`),
      );
    }
    if (settings.editScope === "own" && !own.has(company, current.tallyId)) {
      return refuse(error(OWN_ONLY));
    }
    if (request.operation === "delete" && current.closing.amountPaise !== 0) {
      messages.push(warning("This ledger has a balance. Tally keeps ledgers that have entries."));
    }
  }

  let after: Ledger | null = null;
  if (input) {
    // A change keeps the fields it does not mention.
    after = current ? { ...current.ledger, ...input } : input;
    const clash = matchLedger(ledgers, input.name);
    if (clash && clash.tallyId !== current?.tallyId) {
      messages.push(error(`The ledger '${clash.name}' already exists.`, "name"));
    } else if (!current) {
      const alike = names.find((n) => similarity(input.name, n) > 0.85);
      if (alike) messages.push(warning(`There is a similar ledger '${alike}'.`));
    }
    const groups = await client.groups(company);
    const group = groups.find((g) => loose(g.name) === loose(input.group));
    if (group) after = { ...after, group: group.name };
    else if (!current || loose(current.ledger.group) !== loose(input.group)) {
      const known = groups.map((g) => g.name);
      messages.push(
        error(`There is no group '${input.group}'.${suggestion(input.group, known)}`, "group"),
      );
    }
  }
  return {
    messages,
    before: current?.ledger ?? null,
    after,
    targetId: current?.name ?? null,
    alterId: current?.alterId ?? null,
    entryDate: null,
    tallyKey: current?.tallyId ?? null,
    duplicate: false,
    locked: [],
  };
}

const MAILING = ["address", "state", "country", "pincode"] as const;
const GST = ["gstin", "registrationType"] as const;
const PLAIN = ["billWise", "creditDays", "openingBalance"] as const;

/**
 * What to send to Tally to turn `before` into `after`. Unchanged details are left out, so Tally
 * keeps them as they are. Address and GST details are each sent together.
 */
export function ledgerChanges(before: Ledger, after: Ledger): Ledger {
  const differs = (key: keyof Ledger): boolean =>
    JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  const keys: (keyof Ledger)[] = ["name", "group"];
  if (MAILING.some(differs)) keys.push(...MAILING);
  if (GST.some(differs)) keys.push(...GST);
  keys.push(...PLAIN.filter(differs));
  return LedgerSchema.parse(
    Object.fromEntries(keys.filter((k) => after[k] !== undefined).map((k) => [k, after[k]])),
  );
}
