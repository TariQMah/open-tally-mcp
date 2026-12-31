/** In the entry form, Enter goes to the next field and Backspace in an empty one goes back. */
import { nextTick, type Ref } from "vue";

import { fieldKey } from "../lib/focus.ts";

export function useFieldFlow(root: Readonly<Ref<HTMLElement | null>>) {
  const fields = (): (HTMLInputElement | HTMLTextAreaElement)[] => [
    ...(root.value?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input:not([type=hidden]):not([disabled]), textarea",
    ) ?? []),
  ];

  function move(from: Element, step: 1 | -1): void {
    const list = fields();
    const index = list.indexOf(from as HTMLInputElement);
    if (index < 0) return;
    const field = list[index + step];
    if (field) {
      field.focus();
      field.select();
    } else if (step === 1) {
      // Past the last field: on to Save, which needs its own key press.
      document.querySelector<HTMLElement>("[data-save]")?.focus();
    }
  }

  /** Attach with `@keydown.capture`, so that it runs before the field's own handling. */
  function onKeydown(event: KeyboardEvent): void {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const modified = event.ctrlKey || event.altKey || event.metaKey || event.isComposing;
    const what = fieldKey(event.key, modified, {
      value: field.value,
      multiline: field instanceof HTMLTextAreaElement,
      shift: event.shiftKey,
    });
    if (what === "none") return;
    // With a list of choices open, Enter first picks from it.
    if (what === "next" && field.getAttribute("aria-expanded") === "true") {
      setTimeout(() => move(field, 1), 0);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void nextTick(() => move(field, what === "next" ? 1 : -1));
  }

  return { onKeydown };
}
