import { afterEach, beforeEach, expect, test } from "bun:test";

import { harness, voucher, type Harness } from "../testing.ts";

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.stop();
});

async function submit(narration: string, date = "2026-04-01"): Promise<string> {
  const outcome = await h.core.changes.submit(
    {
      target: "voucher",
      operation: "create",
      company: h.company,
      // Another date, so that the second is not taken for a copy of the first.
      after: voucher({ narration, date }),
    },
    { client: "Test app" },
  );
  if (outcome.status === "refused") throw new Error("refused");
  return outcome.draft.id;
}

const DAY = 24 * 60 * 60 * 1000;
const all = { limit: 50, offset: 0 };

test("cleanup removes old log entries and finished drafts, never unfinished ones", async () => {
  const waiting = await submit("waiting");
  const posted = await submit("posted");
  await h.core.changes.approve(posted, 1);

  h.core.log.cleanUp(30, Date.now() + 29 * DAY);
  expect(h.core.log.list(all).total).toBe(1);
  h.core.log.cleanUp(null, Date.now() + 4000 * DAY);
  expect(h.core.log.list(all).total).toBe(1);

  h.core.log.cleanUp(30, Date.now() + 31 * DAY);
  expect(h.core.log.list(all).total).toBe(0);
  expect(h.core.changes.getDraft(posted)).toBeNull();
  expect(h.core.changes.getDraft(waiting)?.status).toBe("draft");
});

test("deleting by hand removes the chosen entries and their drafts", async () => {
  const first = await submit("first");
  const second = await submit("second", "2026-04-02");
  await h.core.changes.approve(first, 1);
  await h.core.changes.approve(second, 1);
  const entry = h.core.log.list(all).entries.find((e) => e.draftId === first);

  expect(h.core.log.delete({ ids: [entry?.id ?? ""] })).toBe(1);
  expect(h.core.changes.getDraft(first)).toBeNull();
  expect(h.core.log.delete({ before: new Date(Date.now() - DAY).toISOString() })).toBe(0);
  expect(h.core.log.delete({ all: true })).toBe(1);
  expect(h.core.changes.getDraft(second)).toBeNull();
});

test("marks a posted entry that Tally saved differently, also one logged earlier", async () => {
  const id = await submit("posted");
  await h.core.changes.approve(id, 1);
  const entry = () => h.core.log.list(all).entries[0];
  expect(entry()).toMatchObject({ outcome: "posted", savedDifferently: false });

  // The rows as an earlier version left them: only the draft says so.
  const result = JSON.stringify({ ok: false, message: "Check it in Tally." });
  h.core.db.sqlite.query("UPDATE drafts SET tally_result = ? WHERE id = ?").run(result, id);
  expect(entry()?.savedDifferently).toBe(true);

  // A result that is not `ok` on anything but a posted entry means something else.
  h.core.db.sqlite.query("UPDATE log SET outcome = 'unknown'").run();
  expect(entry()?.savedDifferently).toBe(false);

  h.core.db.sqlite.query("UPDATE log SET outcome = 'posted'").run();
  h.core.db.sqlite.query("DELETE FROM drafts WHERE id = ?").run(id);
  expect(entry()).toMatchObject({ draftId: id, savedDifferently: false });
});
