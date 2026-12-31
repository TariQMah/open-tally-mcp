/** A core on a temporary folder against the fake Tally, for tests only. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { VoucherInputSchema, type Voucher, type VoucherInput } from "@otm/shared";
import { FakeTally } from "@otm/tally/fake";

import { createCore, type Core } from "./core.ts";

export const PORT = 47800;

export interface Harness {
  dir: string;
  fake: FakeTally;
  core: Core;
  company: string;
  /** Closes the database and opens it again, as a restart would. */
  restart(): Core;
  stop(): Promise<void>;
}

export function harness(options: { tallyTimeoutMs?: number } = {}): Harness {
  const dir = mkdtempSync(join(tmpdir(), "otm-core-"));
  const fake = new FakeTally();
  const tallyPort = fake.start();
  const open = (): Core => createCore({ dataDir: dir, port: () => PORT, ...options });
  let core = open();
  core.settings.update({ tally: { host: "127.0.0.1", port: tallyPort } });
  const self: Harness = {
    dir,
    fake,
    core,
    company: fake.companyName,
    restart: () => {
      core.db.close();
      core = open();
      self.core = core;
      return core;
    },
    stop: async () => {
      await core.close();
      await fake.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return self;
}

export function voucher(change: Partial<VoucherInput> = {}): Voucher {
  return VoucherInputSchema.parse({
    type: "payment",
    date: "2026-04-01",
    narration: "Rent for April",
    lines: [
      { ledger: "Rent", debit: "1500" },
      { ledger: "Cash", credit: "1500" },
    ],
    ...change,
  });
}

/** How many import requests reached the fake Tally. */
export const imports = (fake: FakeTally): number =>
  fake.requests.filter((r) => r.includes("<TALLYREQUEST>Import</TALLYREQUEST>")).length;
