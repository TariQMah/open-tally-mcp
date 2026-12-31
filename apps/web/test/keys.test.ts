import { describe, expect, test } from "bun:test";

import {
  ARM_MS,
  chordText,
  COMMANDS,
  createGuard,
  decide,
  keyText,
  type Press,
  SETTLE_MS,
} from "../src/lib/keys.ts";

const press = (key: string, more: Partial<Press> = {}): Press => ({
  key,
  code: "",
  ctrl: false,
  alt: false,
  shift: false,
  meta: false,
  altGraph: false,
  repeat: false,
  ...more,
});

describe("the key list", () => {
  test("no key does two things", () => {
    const chords = COMMANDS.flatMap((command) => command.chords.map(chordText));
    expect(chords.filter((chord, i) => chords.indexOf(chord) !== i)).toEqual([]);
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("leaves the browser its own keys", () => {
    const chords = COMMANDS.flatMap((command) => command.chords.map(chordText));
    for (const taken of ["Ctrl+T", "Ctrl+W", "Ctrl+N", "F5", "F12", "Alt+ArrowLeft"]) {
      expect(chords).not.toContain(taken);
    }
  });

  test("shows the keys as written on a keyboard", () => {
    expect(keyText("accept")).toBe("Ctrl+A");
    expect(keyText("edit")).toBe("Ctrl+Enter");
    expect(keyText("back")).toBe("Esc");
    expect(keyText("page-2")).toBe("Alt+2");
  });
});

describe("what a press means", () => {
  test("no single keys while typing, but accept still works", () => {
    for (const key of ["?", " ", "Enter", "Delete", "ArrowDown", "Home"]) {
      expect(decide(press(key), true)).toBeNull();
    }
    expect(decide(press("a", { ctrl: true }), true)?.id).toBe("accept");
    expect(decide(press("d", { alt: true }), true)?.id).toBe("remove");
    expect(decide(press("Escape"), true)?.id).toBe("back");
  });

  test("a held key acts once, except for moving", () => {
    const held = { repeat: true };
    expect(decide(press("a", { ctrl: true, ...held }), false)).toEqual({
      id: "accept",
      run: false,
    });
    expect(decide(press("d", { alt: true, ...held }), false)?.run).toBe(false);
    expect(decide(press("Enter", held), false)?.run).toBe(false);
    expect(decide(press(" ", held), false)?.run).toBe(false);
    expect(decide(press("Delete", held), false)?.run).toBe(false);
    expect(decide(press("ArrowDown", held), false)?.run).toBe(true);
  });

  test("AltGr and Ctrl+Alt are never shortcuts", () => {
    expect(decide(press("a", { ctrl: true, alt: true }), false)).toBeNull();
    expect(decide(press("d", { alt: true, altGraph: true }), false)).toBeNull();
    expect(decide(press("g", { alt: true, meta: true }), false)).toBeNull();
  });

  test("works on layouts without Latin letters or plain digits", () => {
    expect(decide(press("ो", { code: "KeyA", ctrl: true }), false)?.id).toBe("accept");
    expect(decide(press("&", { code: "Digit1", alt: true }), false)?.id).toBe("page-1");
    // AZERTY: the letter printed on the key counts, not its place.
    expect(decide(press("a", { code: "KeyQ", ctrl: true }), false)?.id).toBe("accept");
  });

  test("Shift changes the meaning, except for the question mark", () => {
    expect(decide(press("?", { shift: true }), false)?.id).toBe("help");
    expect(decide(press("Enter", { shift: true }), false)).toBeNull();
  });
});

describe("a dialog that has just opened", () => {
  test("cannot be confirmed by the press that opened it, or its double", () => {
    let now = 1000;
    const guard = createGuard(() => now);
    const openedAt = now;
    expect(guard.mayConfirm(openedAt)).toBe(false);
    now += ARM_MS - 1;
    expect(guard.mayConfirm(openedAt)).toBe(false);
    now += 1;
    expect(guard.mayConfirm(openedAt)).toBe(true);
  });

  test("nor straight after another change", () => {
    let now = 1000;
    const guard = createGuard(() => now);
    guard.changed();
    expect(guard.settled()).toBe(false);
    now += ARM_MS;
    expect(guard.mayConfirm(1000)).toBe(false);
    now = 1000 + SETTLE_MS;
    expect(guard.mayConfirm(1000)).toBe(true);
  });
});
