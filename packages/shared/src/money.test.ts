import { describe, expect, test } from "bun:test";

import { AmountInputSchema, formatMoney, paiseToDecimal, parseMoney } from "./index.ts";

describe("parseMoney", () => {
  test.each([
    ["0", 0],
    ["1500", 150000],
    ["1500.5", 150050],
    ["1,23,456.07", 12345607],
    ["1,234,567", 123456700],
    ["₹ 0.29", 29],
    ["-12.34", -1234],
    [1234.56, 123456],
    ["1.15", 115],
  ])("%p is %p paise", (input, paise) => {
    expect(parseMoney(input)).toEqual({ ok: true, paise });
  });

  test.each(["", "abc", "1.234", "12,34", "1,,000", "1.", ".5", "1e5", "90071992547409930"])(
    "rejects %p",
    (input) => {
      expect(parseMoney(input).ok).toBe(false);
    },
  );

  test("rejects numbers that carry float noise", () => {
    expect(parseMoney(0.1 + 0.2).ok).toBe(false);
  });

  test("input amounts must be above zero", () => {
    expect(AmountInputSchema.safeParse("0").success).toBe(false);
    expect(AmountInputSchema.safeParse("-1").success).toBe(false);
  });
});

describe("formatMoney", () => {
  test.each([
    [0, "0.00"],
    [5, "0.05"],
    [99999, "999.99"],
    [100000, "1,000.00"],
    [12345678, "1,23,456.78"],
    [1234567890, "1,23,45,678.90"],
    [-10000050, "-1,00,000.50"],
  ])("%p is %p", (paise, text) => {
    expect(formatMoney(paise)).toBe(text);
    expect(parseMoney(text)).toEqual({ ok: true, paise });
    expect(parseMoney(paiseToDecimal(paise))).toEqual({ ok: true, paise });
  });

  test("refuses fractions of a paisa", () => {
    expect(() => formatMoney(1.5)).toThrow(RangeError);
  });
});
