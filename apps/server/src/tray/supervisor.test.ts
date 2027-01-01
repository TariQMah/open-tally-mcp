import { beforeEach, expect, test } from "bun:test";

import { GRACE_MS, MAX_FAILURES, SHORT_MS, STALE_MS, TraySupervisor } from "./supervisor.ts";

let now: number;
let launches: number;
let notes: string[];
let supervisor: TraySupervisor;

beforeEach(() => {
  now = 1000;
  launches = 0;
  notes = [];
  supervisor = new TraySupervisor({
    launch: () => void launches++,
    note: (line) => void notes.push(line),
    now: () => now,
  });
});

/** Time passes, looked at every five seconds. */
function pass(ms: number, alive = false): void {
  for (const end = now + ms; now < end;) {
    now += 2000;
    if (alive) supervisor.seen();
    supervisor.tick();
  }
}

test("one that keeps asking is left alone", () => {
  supervisor.start();
  pass(10 * SHORT_MS, true);
  expect(launches).toBe(1);
});

test("one that falls silent is started again, later each time, and then left off", () => {
  supervisor.start();
  const waits: number[] = [];
  for (let n = 1; n < MAX_FAILURES; n++) {
    const from = now;
    while (launches === n) pass(2000);
    waits.push(now - from);
  }
  expect(waits).toEqual(waits.toSorted((a, b) => a - b));
  expect(waits[0]).toBeGreaterThanOrEqual(GRACE_MS);
  pass(10 * SHORT_MS);
  expect(launches).toBe(MAX_FAILURES);
  expect(notes.at(-1)).toContain("left off");
});

test("one that had run well starts the count again", () => {
  supervisor.start();
  for (let n = 0; n < 3 * MAX_FAILURES; n++) {
    const before = launches;
    pass(2 * SHORT_MS, true);
    while (launches === before) pass(2000);
    expect(now).toBeGreaterThan(STALE_MS);
  }
  expect(launches).toBe(3 * MAX_FAILURES + 1);
});

test("stopping the app starts nothing more, and a failed start is only noted", () => {
  supervisor.start();
  supervisor.stop();
  pass(10 * SHORT_MS);
  expect(launches).toBe(1);
  const broken = new TraySupervisor({
    launch: () => {
      throw new Error("no");
    },
    note: (line) => void notes.push(line),
  });
  broken.start();
  expect(notes.at(-1)).toContain("did not start");
});
