/** The icon's "Tally is not connected" comes from requests made anyway, never from its own. */
import { expect, test } from "bun:test";

import { FakeTally } from "@otm/tally/fake";

import { tallyProvider } from "../tally.ts";

test("remembers whether Tally answered the last time it was asked", async () => {
  const fake = new FakeTally();
  const port = fake.start();
  const tally = tallyProvider(() => ({ host: "127.0.0.1", port }));
  expect(tally().transport.answering).toBeNull();
  await tally().client.status();
  expect(tally().transport.answering).toBe(true);
  await fake.stop();
  await expect(tally().client.status()).rejects.toThrow();
  expect(tally().transport.answering).toBe(false);
});
