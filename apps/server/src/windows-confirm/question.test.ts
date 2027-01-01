import { expect, test } from "bun:test";

import type { Answer } from "./answer.ts";
import { IDYES, saidYes, STYLE, TOO_QUICK_MS } from "./question.ts";
import { confirmSteps, OWN_LIMIT_MS } from "./run.ts";

const IDNO = 7;
const IDCANCEL = 2;

test("only a Yes that had time to be read counts", () => {
  expect(saidYes(IDYES, TOO_QUICK_MS)).toBe(true);
  expect(saidYes(IDYES, TOO_QUICK_MS - 1)).toBe(false);
  for (const button of [IDNO, IDCANCEL, 0]) expect(saidYes(button, 60_000)).toBe(false);
});

test("the box asks Yes or No, with No as the default", () => {
  expect(STYLE & 0xf).toBe(0x4); // MB_YESNO
  expect(STYLE & 0xf00).toBe(0x100); // MB_DEFBUTTON2
});

/** Stand-ins for the three boxes, noting which were shown. */
function boxes(yes: boolean, hello: Answer | null, waited = 0) {
  const shown: string[] = [];
  let clock = 1000;
  let limit = -1;
  const answer = confirmSteps(
    {
      question: () => {
        shown.push("question");
        clock += waited;
        return yes;
      },
      hello: async (limitMs) => {
        shown.push("hello");
        limit = limitMs;
        return hello;
      },
      password: () => {
        shown.push("password");
        return "wrong";
      },
    },
    () => clock,
  );
  return { answer, shown, limit: () => limit };
}

test("without a Yes, neither Windows Hello nor the password is asked for", async () => {
  const run = boxes(false, "confirmed");
  expect(await run.answer).toBe("cancelled");
  expect(run.shown).toEqual(["question"]);
});

test("after a Yes, Windows Hello is asked, or the password where there is none", async () => {
  const hello = boxes(true, "confirmed");
  expect(await hello.answer).toBe("confirmed");
  expect(hello.shown).toEqual(["question", "hello"]);
  const password = boxes(true, null);
  expect(await password.answer).toBe("wrong");
  expect(password.shown).toEqual(["question", "hello", "password"]);
});

test("the question uses up part of Windows Hello's time", async () => {
  const run = boxes(true, "confirmed", 30_000);
  await run.answer;
  expect(run.limit()).toBe(OWN_LIMIT_MS - 30_000);
});
