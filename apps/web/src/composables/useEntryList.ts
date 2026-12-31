/** Up, Down, Home and End through the elements marked `data-entry` inside `root`. */
import type { Ref } from "vue";

import type { Actions } from "../lib/commands.ts";
import { type Move, moveIndex } from "../lib/focus.ts";

export function useEntryList(root: Readonly<Ref<HTMLElement | null>>) {
  /** Where the focus was last, so that it can return there. */
  let last = 0;
  const items = (): HTMLElement[] => [
    ...(root.value?.querySelectorAll<HTMLElement>("[data-entry]") ?? []),
  ];
  const current = (target: HTMLElement | null): HTMLElement | null => {
    const entry = target?.closest<HTMLElement>("[data-entry]") ?? null;
    return entry && root.value?.contains(entry) ? entry : null;
  };
  /** True when the arrows belong to the list: on the page itself or on an entry. */
  const onList = (target: HTMLElement | null): boolean =>
    !target ||
    target === document.body ||
    (!!target.closest("#content") && !target.closest(".q-radio, .q-toggle"));

  function focusAt(index: number): void {
    const entry = items()[index];
    if (!entry) return;
    last = index;
    entry.focus({ preventScroll: true });
    entry.scrollIntoView({ block: "nearest" });
  }

  function actions(target: HTMLElement | null): Actions {
    if (!onList(target) || !items().length) return {};
    const move = (to: Move) => ({
      run: () => {
        const list = items();
        const entry = current(target);
        focusAt(moveIndex(to, entry ? list.indexOf(entry) : -1, list.length, last));
      },
    });
    return {
      previous: move("previous"),
      next: move("next"),
      first: move("first"),
      last: move("last"),
    };
  }

  return { items, current, onList, focusAt, actions };
}
