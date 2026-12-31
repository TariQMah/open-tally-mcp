/**
 * The one list of keyboard shortcuts. The key handling, the list of all keys, the bar at the foot
 * of the page and the hints on buttons are all made from it.
 *
 * Choices worth knowing:
 * - Keys follow TallyPrime where the browser lets a page have them.
 * - Ctrl+A accepts, also from inside a text box, as in Tally. To select all the text in a box,
 *   press Home and then Shift+End. Outside a form or an open entry the browser keeps Ctrl+A.
 * - Nothing uses a key the browser keeps for itself (Ctrl+T, Ctrl+W, Ctrl+N, F5, F12,
 *   Alt+Left and Alt+Right). Alt+D normally goes to the address bar; the page takes it over, and
 *   the Delete key does the same job in case a browser does not allow that.
 * - AltGr, used to type characters on many layouts, never counts as Alt or Ctrl.
 */
import { pages } from "../pages.ts";

export type CommandId =
  | (typeof pages)[number]["command"]
  | "goto"
  | "help"
  | "back"
  | "previous"
  | "next"
  | "first"
  | "last"
  | "open"
  | "select"
  | "accept"
  | "edit"
  | "add-line"
  | "remove";

export interface Chord {
  /** The `key` of the event; letters in lower case. */
  key: string;
  ctrl?: true;
  alt?: true;
  /** Also works while the cursor is in a text box. */
  typing?: true;
}

export type KeyGroup = "Anywhere" | "Lists of entries" | "An entry";

export interface Command {
  id: CommandId;
  /** Short words for buttons and the bar. */
  short: string;
  /** What the list of all keys says. */
  help: string;
  group: KeyGroup;
  chords: readonly Chord[];
  /** Holding the key down repeats it. Only for moving about, never for a change. */
  repeats?: true;
}

export const COMMANDS: readonly Command[] = [
  {
    id: "goto",
    short: "Go to",
    help: "Go to a page or action",
    group: "Anywhere",
    chords: [{ key: "g", alt: true, typing: true }],
  },
  ...pages.map((page, index): Command => ({
    id: page.command,
    short: page.label,
    help: `Open ${page.label}`,
    group: "Anywhere",
    chords: [{ key: String(index + 1), alt: true, typing: true }],
  })),
  {
    id: "help",
    short: "All keys",
    help: "Show all keys",
    group: "Anywhere",
    chords: [{ key: "?" }, { key: "F1", typing: true }],
  },
  {
    id: "back",
    short: "Back",
    help: "Go back one step: close a dialog, stop editing, close the entry",
    group: "Anywhere",
    chords: [{ key: "Escape", typing: true }],
  },
  {
    id: "previous",
    short: "Up",
    help: "Previous entry",
    group: "Lists of entries",
    chords: [{ key: "ArrowUp" }],
    repeats: true,
  },
  {
    id: "next",
    short: "Down",
    help: "Next entry",
    group: "Lists of entries",
    chords: [{ key: "ArrowDown" }],
    repeats: true,
  },
  {
    id: "first",
    short: "First",
    help: "First entry",
    group: "Lists of entries",
    chords: [{ key: "Home" }],
  },
  {
    id: "last",
    short: "Last",
    help: "Last entry",
    group: "Lists of entries",
    chords: [{ key: "End" }],
  },
  {
    id: "open",
    short: "Open",
    help: "Open the entry",
    group: "Lists of entries",
    chords: [{ key: "Enter" }],
  },
  {
    id: "select",
    short: "Select",
    help: "Select the entry, to approve or delete several together",
    group: "Lists of entries",
    chords: [{ key: " " }],
  },
  {
    id: "accept",
    short: "Accept",
    help: "Accept: save, or approve. Approving asks first; press Ctrl+A or Enter again",
    group: "An entry",
    chords: [{ key: "a", ctrl: true, typing: true }],
  },
  {
    id: "edit",
    short: "Edit",
    help: "Edit the open entry",
    group: "An entry",
    chords: [{ key: "Enter", ctrl: true }],
  },
  {
    id: "add-line",
    short: "Add line",
    help: "Add a line while editing",
    group: "An entry",
    chords: [{ key: "a", alt: true, typing: true }],
  },
  {
    id: "remove",
    short: "Delete",
    help: "Reject an entry, or delete a line, note or log record. Always asks first",
    group: "An entry",
    chords: [{ key: "d", alt: true, typing: true }, { key: "Delete" }],
  },
];

/** Keys that work inside the entry form. They are listed, and handled by the form itself. */
export const FORM_KEYS: readonly (readonly [string, string])[] = [
  ["Enter", "Next field"],
  ["Backspace", "In an empty box: previous field"],
  ["Shift+Enter", "New line in the narration"],
  ["Down", "Open the choices of a list"],
  ["Home, Shift+End", "Select all the text in a box"],
];

export const commandById = (id: CommandId): Command => COMMANDS.find((item) => item.id === id)!;

const NAMES: Record<string, string> = {
  " ": "Space",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Escape: "Esc",
  Delete: "Del",
};

export function chordText(chord: Chord): string {
  const key = NAMES[chord.key] ?? (chord.key.length === 1 ? chord.key.toUpperCase() : chord.key);
  return `${chord.ctrl ? "Ctrl+" : ""}${chord.alt ? "Alt+" : ""}${key}`;
}

/** The key shown beside a button. */
export const keyText = (id: CommandId): string => chordText(commandById(id).chords[0]!);

/** The same, as `aria-keyshortcuts` wants it. */
export const ariaKeys = (id: CommandId): string =>
  commandById(id)
    .chords.map((chord) => chordText(chord).replace("Ctrl+", "Control+").replace("Esc", "Escape"))
    .join(" ");

export interface Press {
  key: string;
  /** The physical key, for keyboards whose letters are not Latin. */
  code: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  altGraph: boolean;
  repeat: boolean;
}

function keyOf(press: Press): string {
  if (!press.alt && !press.ctrl) return press.key;
  // With Alt or Ctrl, a Devanagari or similar layout gives no Latin letter; AZERTY gives no digit.
  const digit = /^Digit(\d)$/.exec(press.code);
  if (digit) return digit[1]!;
  if (/^[a-z]$/i.test(press.key)) return press.key.toLowerCase();
  const letter = /^Key([A-Z])$/.exec(press.code);
  return letter ? letter[1]!.toLowerCase() : press.key;
}

function matches(chord: Chord, press: Press): boolean {
  if (press.meta || press.altGraph) return false;
  if (!!chord.ctrl !== press.ctrl || !!chord.alt !== press.alt) return false;
  // "?" needs Shift on most layouts; every other chord is without it.
  if (press.shift && chord.key !== "?") return false;
  return keyOf(press) === chord.key;
}

export interface Decision {
  id: CommandId;
  /** False for a repeat of a key that must act once. It is still kept from the browser. */
  run: boolean;
}

/** `typing` is true while the cursor is in a text box. */
export function decide(press: Press, typing: boolean): Decision | null {
  for (const command of COMMANDS) {
    for (const chord of command.chords) {
      if (!matches(chord, press) || (typing && !chord.typing)) continue;
      return { id: command.id, run: !press.repeat || !!command.repeats };
    }
  }
  return null;
}

/** A dialog ignores "confirm" until it has been on screen this long. */
export const ARM_MS = 400;
/** After a change, keys and confirmations for another change are ignored this long. */
export const SETTLE_MS = 600;

/** Stops a double press, or a double click, from doing two things. */
export function createGuard(clock: () => number = () => performance.now()) {
  let changed = -Infinity;
  return {
    now: clock,
    changed(): void {
      changed = clock();
    },
    settled: (): boolean => clock() - changed >= SETTLE_MS,
    mayConfirm: (openedAt: number): boolean =>
      clock() - openedAt >= ARM_MS && clock() - changed >= SETTLE_MS,
  };
}

export const guard = createGuard();
