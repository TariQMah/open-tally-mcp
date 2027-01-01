import { expect, test } from "bun:test";

import { findCompany, type Call } from "./call.ts";
import { Shown } from "./text.ts";

const ACME = "Acme\u{E0067} Traders 9876543210";
const OTHER = "Bharat Stores";

const call = (hide: boolean): Call =>
  ({
    shown: new Shown(hide),
    tally: { status: async () => ({ companies: [{ name: ACME }, { name: OTHER }] }) },
  }) as unknown as Call; // Only these two are looked at.

test("finds a company named with invisible characters, with private details hidden or not", async () => {
  for (const hide of [false, true]) {
    const typed = [
      new Shown(hide).clean(ACME),
      `Acme\u{E0067} Traders ${hide ? "[hidden]" : "9876543210"}`,
      "Ac\u200Bme Traders",
    ];
    for (const name of typed) expect((await findCompany(call(hide), name)).name).toBe(ACME);
  }
});

test("does not match on a hidden number", async () => {
  await expect(findCompany(call(true), "Traders 98765")).rejects.toThrow("No open company");
});
