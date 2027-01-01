import { expect, test } from "bun:test";

import { askInChild, confirmWithWindows } from "./ask.ts";
import { logonName } from "./password.ts";
import { guid } from "./win32.ts";

/** A stand-in for the check's process. */
const child = (script: string): string[] => [process.execPath, "-e", script];
const says = (text: string, code = 0): string[] =>
  child(`process.stdout.write(${JSON.stringify(text)}); process.exit(${code})`);

test("takes the answer from the process it started", async () => {
  expect(await askInChild(says('{"answer":"confirmed"}\n'))).toBe("confirmed");
  expect(await askInChild(says('{"answer":"wrong"}\n'))).toBe("wrong");
});

test("believes nothing from a process that ended badly or said something else", async () => {
  expect(await askInChild(says('{"answer":"confirmed"}', 1))).toBe("failed");
  expect(await askInChild(says(""))).toBe("failed");
  expect(await askInChild(says("confirmed"))).toBe("failed");
  expect(await askInChild(says('{"answer":"yes"}'))).toBe("failed");
  expect(await askInChild(says('{"answer":"confirmed","more":1}'))).toBe("failed");
  expect(await askInChild(["/no/such/program"])).toBe("failed");
});

const forever = child(
  'process.stdout.write(\'{"answer":"confirmed"}\'); setInterval(() => {}, 1000)',
);

test("ends a process that takes too long", async () => {
  expect(await askInChild(forever, undefined, 300)).toBe("timed_out");
});

test("ends the process when the app stops", async () => {
  const closing = new AbortController();
  setTimeout(() => closing.abort(), 300);
  expect(await askInChild(forever, closing.signal)).toBe("cancelled");
  expect(await askInChild(forever, closing.signal)).toBe("cancelled");
});

test.skipIf(process.platform === "win32")("refuses where there is no Windows", async () => {
  expect(await confirmWithWindows()).toBe("not_possible");
});

test("names the account for the sign-in as Windows expects", () => {
  const local = (typed: string) => logonName(typed, "DESK\\asha", "desk");
  expect(local("MicrosoftAccount\\asha@example.com")).toEqual({
    domain: "MicrosoftAccount",
    user: "asha@example.com",
  });
  expect(local("asha@example.com")).toEqual({
    domain: "MicrosoftAccount",
    user: "asha@example.com",
  });
  expect(local("asha")).toEqual({ domain: "DESK", user: "asha" });
  expect(logonName("asha@firm.example", "FIRM\\asha", "desk")).toEqual({
    domain: null,
    user: "asha@firm.example",
  });
});

test("lays a GUID out as Windows does", () => {
  expect(Buffer.from(guid("00000036-0000-0000-c000-000000000046")).toString("hex")).toBe(
    "3600000000000000c000000000000046",
  );
});
