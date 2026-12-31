/** Ledger and group names from Tally, for the pickers. */
import { GroupListResponseSchema, LedgerListResponseSchema } from "@otm/shared";

import { query, request } from "../api/client.ts";

export type MasterKind = "ledger" | "group";

export interface Choice {
  name: string;
  /** The group of a ledger, or the parent of a group. */
  under: string;
}

/** `null` when Tally cannot be asked; the name can still be typed. */
export async function searchMasters(
  kind: MasterKind,
  company: string,
  text: string,
): Promise<Choice[] | null> {
  const params = query({ company, query: text.trim().slice(0, 200), limit: 20 });
  try {
    if (kind === "ledger") {
      const answer = await request("GET", `/api/ledgers${params}`, LedgerListResponseSchema);
      return answer.ledgers.map(({ name, group }) => ({ name, under: group }));
    }
    const answer = await request("GET", `/api/groups${params}`, GroupListResponseSchema);
    return answer.groups.map(({ name, parent }) => ({ name, under: parent }));
  } catch {
    return null;
  }
}
