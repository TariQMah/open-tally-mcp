import { describe, expect, test } from "bun:test";

import { afterRemoval, fieldKey, findActions, moveIndex } from "../src/lib/focus.ts";

describe("moving through entries", () => {
  test("stops at the ends", () => {
    expect(moveIndex("next", 0, 3)).toBe(1);
    expect(moveIndex("next", 2, 3)).toBe(2);
    expect(moveIndex("previous", 0, 3)).toBe(0);
    expect(moveIndex("first", 2, 3)).toBe(0);
    expect(moveIndex("last", 0, 3)).toBe(2);
    expect(moveIndex("next", 0, 0)).toBe(-1);
  });

  test("comes back to where it was", () => {
    expect(moveIndex("next", -1, 5, 3)).toBe(3);
    expect(moveIndex("previous", -1, 2, 9)).toBe(1);
  });

  test("after an entry leaves the list", () => {
    expect(afterRemoval(1, 3)).toBe(1);
    expect(afterRemoval(2, 3)).toBe(1);
    expect(afterRemoval(0, 1)).toBe(-1);
  });
});

describe("keys in the entry form", () => {
  const field = { value: "", multiline: false, shift: false };
  test("Enter goes on and Backspace in an empty box goes back", () => {
    expect(fieldKey("Enter", false, field)).toBe("next");
    expect(fieldKey("Backspace", false, field)).toBe("back");
    expect(fieldKey("Backspace", false, { ...field, value: "12" })).toBe("none");
    expect(fieldKey("Enter", false, { ...field, multiline: true, shift: true })).toBe("none");
    expect(fieldKey("Enter", true, field)).toBe("none");
  });
});

test("Go to finds by any words", () => {
  const items = [{ label: "Approval history" }, { label: "Log" }, { label: "Approvals" }];
  expect(findActions(items, "appr").map((item) => item.label)).toHaveLength(2);
  expect(findActions(items, "hist appr")).toEqual([{ label: "Approval history" }]);
  expect(findActions(items, "")).toHaveLength(3);
});
