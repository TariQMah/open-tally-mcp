/** The XML requests. Every value placed in them is escaped here. */
import { compactDate } from "./values.ts";
import { escapeXml } from "./xml.ts";

export interface Scope {
  company?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

function variables(scope: Scope): string {
  const { company, from, to } = scope;
  return (
    "<STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>" +
    (company === undefined ? "" : `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>`) +
    (from === undefined ? "" : `<SVFROMDATE TYPE="Date">${compactDate(from)}</SVFROMDATE>`) +
    (to === undefined ? "" : `<SVTODATE TYPE="Date">${compactDate(to)}</SVTODATE>`) +
    "</STATICVARIABLES>"
  );
}

function exportEnvelope(type: "Collection" | "Data", id: string, desc: string): string {
  return (
    "<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST>" +
    `<TYPE>${type}</TYPE><ID>${escapeXml(id)}</ID></HEADER><BODY><DESC>${desc}</DESC></BODY></ENVELOPE>`
  );
}

export interface CollectionSpec extends Scope {
  type: "Company" | "Ledger" | "Group" | "VoucherType" | "Voucher" | "Bill";
  fetch: string;
  /** TDL formula. Build any text in it with `tdlString`. */
  filter?: string;
}

export function collectionRequest(spec: CollectionSpec): string {
  const filtered = spec.filter !== undefined;
  return exportEnvelope(
    "Collection",
    "OtmCollection",
    variables(spec) +
      '<TDL><TDLMESSAGE><COLLECTION NAME="OtmCollection" ISMODIFY="No">' +
      `<TYPE>${spec.type}</TYPE><FETCH>${spec.fetch}</FETCH>` +
      (filtered ? "<FILTER>OtmFilter</FILTER>" : "") +
      "</COLLECTION>" +
      (spec.filter === undefined
        ? ""
        : `<SYSTEM TYPE="Formulae" NAME="OtmFilter">${escapeXml(spec.filter)}</SYSTEM>`) +
      "</TDLMESSAGE></TDL>",
  );
}

/** One of Tally's own reports, such as "Balance Sheet". */
export function reportRequest(report: string, scope: Scope): string {
  return exportEnvelope("Data", report, variables(scope));
}

/** Asks which period Tally really applied, and whether it is in Education mode. */
export function periodRequest(scope: Scope): string {
  const fields = [
    ["From", '$$PyrlYYYYMMDDFormat:##SVFromDate:""', "FROMDATE"],
    ["To", '$$PyrlYYYYMMDDFormat:##SVToDate:""', "TODATE"],
    ["Edu", "$$LicenseInfo:IsEducationalMode", "EDUCATION"],
  ] as const;
  const definitions = fields
    .map(
      ([name, set, tag]) =>
        `<FIELD NAME="Otm${name}"><SET>${escapeXml(set)}</SET><XMLTAG>${tag}</XMLTAG></FIELD>`,
    )
    .join("");
  return exportEnvelope(
    "Data",
    "OtmPeriod",
    variables(scope) +
      '<TDL><TDLMESSAGE><REPORT NAME="OtmPeriod"><FORMS>OtmForm</FORMS></REPORT>' +
      '<FORM NAME="OtmForm"><PARTS>OtmPart</PARTS><XMLTAG>DATA</XMLTAG></FORM>' +
      '<PART NAME="OtmPart"><LINES>OtmLine</LINES><REPEAT>OtmLine : OtmCompany</REPEAT>' +
      "<SCROLLED>Vertical</SCROLLED></PART>" +
      '<LINE NAME="OtmLine"><FIELDS>OtmFrom,OtmTo,OtmEdu</FIELDS><XMLTAG>ROW</XMLTAG></LINE>' +
      definitions +
      '<COLLECTION NAME="OtmCompany"><TYPE>Company</TYPE><FILTER>OtmCurrent</FILTER></COLLECTION>' +
      '<SYSTEM TYPE="Formulae" NAME="OtmCurrent">$Name = ##SVCurrentCompany</SYSTEM>' +
      "</TDLMESSAGE></TDL>",
  );
}

/** `message` is ready-made XML for one LEDGER or VOUCHER element. */
export function importRequest(
  id: "All Masters" | "Vouchers",
  company: string,
  message: string,
): string {
  return (
    "<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE>" +
    `<ID>${id}</ID></HEADER><BODY><DESC><STATICVARIABLES>` +
    `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>` +
    `<DATA><TALLYMESSAGE xmlns:UDF="TallyUDF">${message}</TALLYMESSAGE></DATA></BODY></ENVELOPE>`
  );
}
