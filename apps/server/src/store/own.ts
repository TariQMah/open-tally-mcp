/** Which ledgers this app created. Vouchers carry that mark in Tally itself; ledgers cannot. */
import { and, eq } from "drizzle-orm";

import type { Db } from "../db/open.ts";
import { ownLedgers } from "../db/schema.ts";

export class OwnLedgers {
  constructor(private readonly db: Db) {}

  add(company: string, tallyId: string): void {
    this.db.orm.insert(ownLedgers).values({ company, tallyId }).onConflictDoNothing().run();
  }

  has(company: string, tallyId: string): boolean {
    const row = this.db.orm
      .select()
      .from(ownLedgers)
      .where(and(eq(ownLedgers.company, company), eq(ownLedgers.tallyId, tallyId)))
      .get();
    return row !== undefined;
  }
}
