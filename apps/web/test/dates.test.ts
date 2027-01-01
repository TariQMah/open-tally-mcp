import { describe, expect, test } from "bun:test";

import { addDays, boxText, longText, monthGrid, parseDate } from "../src/lib/dates.ts";

const read = (text: string, base = "2027-04-15") => {
  const result = parseDate(text, base);
  return result.ok ? result.iso : "invalid";
};

describe("dates typed day first", () => {
  test("in the usual ways", () => {
    for (const text of ["1-4-26", "1/4/2026", "1.4.26", "1 Apr 2026", "01-04-2026", "1-April-26"]) {
      expect(read(text)).toBe("2026-04-01");
    }
    expect(read("2026-04-01")).toBe("2026-04-01");
    expect(read("2 sept 26")).toBe("2026-09-02");
  });

  test("takes what is left out from the date already there", () => {
    expect(read("7")).toBe("2027-04-07");
    expect(read("7-5")).toBe("2027-05-07");
    expect(read("")).toBe("");
  });

  test("a day and month stay in the financial year of the date already there", () => {
    expect(read("1-4", "2027-01-01")).toBe("2026-04-01");
    expect(read("15-1", "2026-12-15")).toBe("2027-01-15");
    expect(read("31-3", "2027-04-15")).toBe("2028-03-31");
    expect(read("29-2", "2027-05-01")).toBe("2028-02-29");
    expect(read("29-2", "2028-05-01")).toBe("invalid");
  });

  test("says when it is not a date", () => {
    for (const text of ["31-4-27", "29-2-27", "1-13-27", "0", "1-4-202", "apr", "1-4-27-9", "x"]) {
      expect(read(text)).toBe("invalid");
    }
    expect(read("29-2-28")).toBe("2028-02-29");
  });

  test("is written back with the month in words", () => {
    expect(boxText("2027-04-01")).toBe("1-Apr-2027");
    expect(longText("2027-04-01")).toBe("Thursday, 1 April 2027");
    expect(read(boxText("2027-04-01"))).toBe("2027-04-01");
  });

  test("fills a calendar month, Monday first", () => {
    const weeks = monthGrid(2027, 4);
    expect(weeks[0]).toEqual([0, 0, 0, 1, 2, 3, 4]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(30);
    expect(addDays("2027-03-31", 1)).toBe("2027-04-01");
  });
});
