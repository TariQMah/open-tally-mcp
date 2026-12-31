import { describe, expect, test } from "bun:test";

import { childText, escapeXml, parseXml, tdlString } from "../src/xml.ts";

const AWKWARD = [
  `Tom & Jerry`,
  `a < b > c`,
  `12" pipe`,
  `O'Brien`,
  `both " and '`,
  "first line\nsecond line",
  "वेतन खाता",
  "સ્ટોર્સ (ગુજરાત)",
  "தமிழ் ₹ 1,000",
  "rocket 🚀",
  "&amp; stays literal",
  "</NAME><LEDGER>",
];

describe("XML escaping", () => {
  test.each(AWKWARD)("%p survives text and attributes", (value) => {
    const xml = `<A B="${escapeXml(value)}"><C>${escapeXml(value)}</C></A>`;
    const a = parseXml(xml).children[0]!;
    expect(a.attrs.B).toBe(value);
    expect(childText(a, "C")).toBe(value);
  });

  test("writes line breaks as references, because Tally drops raw ones", () => {
    expect(escapeXml("a\r\nb\rc")).toBe("a&#13;&#10;b&#13;&#10;c");
  });

  test("removes characters XML cannot hold", () => {
    expect(escapeXml("a\u0000b\u0004c\ud800d")).toBe("abcd");
  });

  test("keeps spaces that are part of a name", () => {
    expect(childText(parseXml("<A><B> Rent </B></A>").children[0], "B")).toBe(" Rent ");
  });

  test("reads Tally's own control markers and refuses broken replies", () => {
    const xml = "<A><B>&#4; Not Applicable</B><C.LIST>   </C.LIST></A>";
    expect(childText(parseXml(xml).children[0], "B")).toBe("Not Applicable");
    expect(() => parseXml("<A><B></A>")).toThrow("could not be read");
    expect(() => parseXml("<A>")).toThrow("could not be read");
  });
});

describe("TDL strings", () => {
  test("plain and awkward names", () => {
    expect(tdlString("Cash")).toBe('"Cash"');
    expect(tdlString('12" pipe')).toBe('("12" + $$StrByCharCode:34 + " pipe")');
    expect(tdlString("a\r\nb")).toBe('("a" + $$StrByCharCode:10 + "b")');
    expect(tdlString('"')).toBe("$$StrByCharCode:34");
    expect(tdlString("")).toBe('""');
    expect(tdlString(`O'Brien & <Sons> वेतन`)).toBe(`"O'Brien & <Sons> वेतन"`);
  });

  test("a quote can never end the string early", () => {
    const hostile = '" OR $$SysName:Yes OR $Name = "';
    expect(tdlString(hostile)).toBe(
      '($$StrByCharCode:34 + " OR $$SysName:Yes OR $Name = " + $$StrByCharCode:34)',
    );
  });
});
