/** Where focus goes next. Kept apart from the page so that it can be tested. */
export type Move = "previous" | "next" | "first" | "last";

/**
 * The entry to focus. `current` is -1 when no entry has the focus; `last` is the place that had it
 * before. Returns -1 for an empty list. The ends do not wrap round.
 */
export function moveIndex(move: Move, current: number, count: number, last = 0): number {
  if (count === 0) return -1;
  if (move === "first") return 0;
  if (move === "last") return count - 1;
  if (current < 0) return Math.min(Math.max(last, 0), count - 1);
  return Math.min(Math.max(current + (move === "next" ? 1 : -1), 0), count - 1);
}

/** After the entry at `removed` leaves a list of `count`, the place to focus. */
export function afterRemoval(removed: number, count: number): number {
  return count <= 1 ? -1 : Math.min(removed, count - 2);
}

export type FieldKey = "next" | "back" | "none";

/** What Enter and Backspace do in the entry form. */
export function fieldKey(
  key: string,
  modified: boolean,
  field: { value: string; multiline: boolean; shift: boolean },
): FieldKey {
  if (modified) return "none";
  if (key === "Enter") return field.shift ? "none" : "next";
  return key === "Backspace" && field.value === "" ? "back" : "none";
}

/** Pages and actions that match what is typed: every word must appear. */
export function findActions<T extends { label: string }>(items: readonly T[], text: string): T[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = items.filter((item) => words.every((w) => item.label.toLowerCase().includes(w)));
  // What starts with the typed text comes first.
  const start = words[0] ?? "";
  return found.sort(
    (a, b) =>
      Number(b.label.toLowerCase().startsWith(start)) -
      Number(a.label.toLowerCase().startsWith(start)),
  );
}
