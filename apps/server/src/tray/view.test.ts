import { expect, test } from "bun:test";
import { join } from "node:path";

import { icoImage } from "./ico.ts";
import { clickPage, menuOf, PAGE_PATHS, viewOf, type TrayStatus } from "./view.ts";

const status = (change: Partial<TrayStatus> = {}): TrayStatus => ({
  waiting: 0,
  unfinished: 0,
  tally: "unknown",
  ...change,
});

test("hover text and picture", () => {
  expect(viewOf(status())).toEqual({ picture: "plain", tip: "Open Tally MCP" });
  expect(viewOf(status({ waiting: 1 }))).toEqual({
    picture: "waiting",
    tip: "Open Tally MCP\n1 entry waits for approval",
  });
  expect(viewOf(status({ waiting: 3, tally: "connected" })).tip).toBe(
    "Open Tally MCP\n3 entries wait for approval",
  );
  expect(viewOf(status({ unfinished: 1 }))).toEqual({
    picture: "waiting",
    tip: "Open Tally MCP\n1 entry is unfinished",
  });
  expect(viewOf(status({ tally: "not_connected" }))).toEqual({
    picture: "plain",
    tip: "Open Tally MCP\nTally is not connected",
  });
  const longest = viewOf(
    status({ waiting: 99_999, unfinished: 99_999, tally: "not_connected" }),
  ).tip;
  // Windows cuts the hover text at 127 characters.
  expect(longest.length).toBeLessThanOrEqual(127);
});

test("where a click leads", () => {
  expect(clickPage(status())).toBe("home");
  expect(clickPage(status({ waiting: 2 }))).toBe("approvals");
  expect(clickPage(status({ unfinished: 2 }))).toBe("approvals");
  expect(PAGE_PATHS.updates).toBe("/settings?section=updates");
});

test("menu", () => {
  const labels = (s: TrayStatus) => menuOf(s).map((i) => (i === "separator" ? "-" : i.label));
  expect(labels(status())).toEqual(["Open", "Check for updates", "-", "Quit"]);
  expect(labels(status({ waiting: 2 }))).toEqual([
    "Open",
    "Entries waiting (2)",
    "Check for updates",
    "-",
    "Quit",
  ]);
  // Only unfinished entries still show the red dot, so the menu has to name them.
  expect(labels(status({ unfinished: 1 }))).toEqual([
    "Open",
    "1 entry was not finished",
    "Check for updates",
    "-",
    "Quit",
  ]);
  expect(labels(status({ waiting: 1, unfinished: 3 }))).toContain("3 entries were not finished");
  expect(menuOf(status())[0]).toMatchObject({ id: "open", bold: true });
});

test("the picture for a size comes from the icon file", async () => {
  const file = join(import.meta.dir, "../../../../assets/logo/tray.ico");
  const ico = await Bun.file(file).bytes();
  expect(icoImage(ico, 20).size).toBe(20);
  expect(icoImage(ico, 28).size).toBe(32);
  expect(icoImage(ico, 200).size).toBe(48);
  // A bitmap: its header, the pixels and the mask.
  expect(icoImage(ico, 16).bytes).toHaveLength(40 + 16 * 16 * 4 + 4 * 16);
});
