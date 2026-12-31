# TallyPrime over XML: what was observed

Proved against a real TallyPrime in **Education mode**, on a disposable company, in January 2027. Nothing here has been
checked on a licensed Tally yet. `packages/tally/scripts/real-check.ts` repeats the main checks; see `AGENTS.md` for
the rules before running it.

## Do not send: these stopped Tally

| Request | What happened |
|---|---|
| Delete a ledger with nothing inside: `<LEDGER NAME="x" ACTION="Delete"></LEDGER>` | Tally raised an error and stopped. With a `<NAME.LIST><NAME>x</NAME></NAME.LIST>` child the delete works |
| Export one voucher as an object: `<TYPE>Object</TYPE><SUBTYPE>Voucher</SUBTYPE><ID TYPE="Name">ID: n</ID>` | Tally stopped answering until restarted |

The transport refuses both, and tests check that no operation produces them. Each was seen once; neither was repeated.

## Transport

- Send UTF-16LE with `Content-Type: text/xml;charset=utf-16`; replies come back the same way. Indian-language text
  survives.
- A request Tally cannot read gets `<RESPONSE>Unknown Request, cannot be processed</RESPONSE>`. Unescaped `<`, `>`
  or an unquoted attribute is enough.
- Replies contain control references such as `&#4;` (`&#4; Not Applicable`), so a strict XML parser fails.
- Raw line breaks in a text value are dropped. `&#13;&#10;` is kept.
- TDL has no escape inside a quoted string. Join quotes and line breaks with `$$StrByCharCode:34` and `:10`.
- TYPE `Collection` exports with `FETCH` and a `SYSTEM` formula filter are enough for every read.

## Dates and periods

- Education mode accepts only the **1st, 2nd and 31st**. Other dates in `SVFROMDATE` / `SVTODATE` are **silently
  ignored**, so a report may cover a period you did not ask for. The `OtmPeriod` request reads back
  `##SVFromDate`, `##SVToDate` and `$$LicenseInfo:IsEducationalMode`.
- `$$Date:"…"` comparisons in filters did not work. `$$PyrlYYYYMMDDFormat:$Date:"" >= "20250915"` does.
- The voucher collection is limited to the period. Searching all years of a large company takes several seconds, even
  for one `$Guid`; one month takes milliseconds. Look in a narrow period first.
- The company's `ENDINGAT` is the date of its newest entry.

## Identifiers

| Identifier | Use |
|---|---|
| `GUID` | Stable id of a voucher or ledger. Used as `tallyId` |
| `MasterID` | Stable number; the only reliable way found to address an entry made inside Tally |
| `AlterID` | Goes up on every change to that entry, so it detects "changed since read". Posting a voucher does not change its ledgers' AlterID |
| `REMOTEID` | Ours to choose on import. Kept, read back as `$RemoteGUID`, and survives later alters |

- `ACTION="Create"` with a `REMOTEID` that already exists **alters** that voucher and reports `ALTERED`. This makes a
  retry after a lost reply safe, provided the voucher is looked up first.
- For an entry without a remote id, the exported `REMOTEID` attribute is its GUID, but importing with it does **not**
  find the entry: a second voucher is created.

## Alter and delete

Address a voucher as
`<VOUCHER DATE="yyyymmdd" TAGNAME="Master ID" TAGVALUE="n" VCHTYPE="Journal" ACTION="Alter">`.

- `DATE` must be the entry's **present** date. With a wrong date or unknown number, **Alter creates a new voucher**
  (`CREATED` 1). Delete just answers "Voucher does not exist!". So read first, and treat `CREATED` as a failure and
  remove the extra entry.
- An alter replaces the ledger lines and their allocations. Anything not sent is lost, so entries holding stock,
  cost centres, GST detail, reconciliation dates and the like must not be altered this way.
- `EFFECTIVEDATE` does not follow `DATE`; send both.
- In Education mode an alter to a disallowed date reports `ALTERED`, changes the rest and keeps the old date. Always
  read back.
- A refused alter (unbalanced, unknown ledger) reports `ERRORS` and leaves the entry unchanged.

## Ledgers

- `ACTION="Create"` for an existing name (any capitals) **alters** it. `ACTION="Alter"` for a missing name **creates**
  it. Check existence first.
- Alter merges: fields not sent stay. A new `NAME.LIST` renames and keeps the MasterID.
- Deleting a ledger with entries answers "Cannot be deleted!".
- Address, state, country, pincode (`LEDMAILINGDETAILS.LIST`), GSTIN and registration type (`LEDGSTREGDETAILS.LIST`),
  bill-wise, credit days and opening balance all read back as written.
- Old books can hold ledger names that differ only by surrounding spaces. Do not trim names read from Tally.

## Import replies and exceptions

`CREATED`, `ALTERED`, `DELETED`, `ERRORS`, `EXCEPTIONS`, `LASTVCHID`, and `LINEERROR` with the reason.

- `EXCEPTIONS` means Tally **kept the failed voucher or master** in its Import Exceptions list. It is outside the books
  and was not found in any collection.
- A voucher exception can be removed with `ACTION="Delete"` and its `REMOTEID`; a ledger exception with a ledger
  delete by name.
- Posting a valid voucher with the same `REMOTEID` turns the exception into a real voucher (`ALTERED` 1).

## Vouchers

- Journal, payment, receipt and contra were created, read back, altered and deleted.
- Bank allocations: `Cheque`, `Inter Bank Transfer` with `TRANSFERMODE` NEFT, RTGS or IMPS, `UPI`, `Card`, `Others`
  and `e-Fund Transfer` were all kept.
- Bill allocations: `New Ref` and `Agst Ref` with a due date in `BILLCREDITPERIOD` work, and show in the `Bill`
  collection. `Advance` and `On Account` have not been tried.
- A voucher type set to manual numbering keeps the number sent; automatic types assign their own, and an alter keeps it.
- `ALLLEDGERENTRIES` covers invoice vouchers too, including the accounting side of stock lines.

## Reports

- Ledger `OpeningBalance` and `ClosingBalance` follow the period. Debit is negative.
- The reserved Profit & Loss ledger's closing balance includes the profit, so a trial balance must use its opening.
- Tally's built-in `Trial Balance`, `Balance Sheet`, `Profit and Loss`, `Bills Payable` and `Bills Receivable` can be
  exported with TYPE `Data`. Our group totals and bill totals agreed with them.

## Still open

- Licensed TallyPrime: ordinary dates, and whether anything above differs.
- A company with no company open, several companies open, or a security password.
- Other releases of TallyPrime.
