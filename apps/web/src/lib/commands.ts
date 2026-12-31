/**
 * Joins the keys of `keys.ts` to what each part of the page can do just now. A part adds a layer;
 * the bar at the foot and the key handling both ask the layers the same question.
 */
import { shallowRef } from "vue";

import { type CommandId, decide, type Press } from "./keys.ts";

export interface Action {
  run: () => void;
  /** Words for the bar, when the usual ones do not say enough. */
  hint?: string;
}

export type Actions = Partial<Record<CommandId, Action>>;

export interface Layer {
  actions: (target: HTMLElement | null) => Actions;
  /** Only while the focus is inside this element. Such layers come first. */
  within?: () => HTMLElement | null;
  /** Belongs to a dialog. While a dialog is open only these are asked. */
  dialog?: true;
}

export const layers = shallowRef<readonly Layer[]>([]);

export function addLayer(layer: Layer): () => void {
  layers.value = [...layers.value, layer];
  return () => {
    layers.value = layers.value.filter((item) => item !== layer);
  };
}

export function available(target: HTMLElement | null, dialogOpen: boolean): Actions {
  const asked = layers.value
    .filter((layer) => !!layer.dialog === dialogOpen)
    .filter((layer) => !layer.within || layer.within()?.contains(target))
    // The nearest first: inside the focused element, then the newest.
    .reverse()
    .sort((a, b) => Number(!!b.within) - Number(!!a.within));
  const found: Actions = {};
  for (const layer of asked) {
    for (const [id, action] of Object.entries(layer.actions(target)) as [CommandId, Action][]) {
      found[id] ??= action;
    }
  }
  return found;
}

const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset"]);

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.has(target.type);
  return target instanceof HTMLTextAreaElement || target.isContentEditable;
}

export const dialogOpen = (): boolean => !!document.querySelector(".q-dialog");
const menuOpen = (): boolean => !!document.querySelector(".q-menu");

const toPress = (event: KeyboardEvent, repeat: boolean): Press => ({
  key: event.key,
  code: event.code,
  ctrl: event.ctrlKey,
  alt: event.altKey,
  shift: event.shiftKey,
  meta: event.metaKey,
  altGraph: event.getModifierState("AltGraph"),
  repeat,
});

/** Listens before every component, so that a held key is stopped before a button sees it. */
export function listenForKeys(): () => void {
  const held = new Set<string>();
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const repeat = event.repeat || (!!event.code && held.has(event.code));
    held.add(event.code);
    const target = event.target instanceof HTMLElement ? event.target : null;
    const typing = isTyping(target);
    if (repeat) {
      const enter = event.key === "Enter" && !(target instanceof HTMLTextAreaElement);
      if (enter || (event.key === " " && !typing)) return swallow(event);
    }
    const decision = decide(toPress(event, repeat), typing);
    if (!decision) return;
    const { id } = decision;
    const dialog = dialogOpen();
    // An open list or menu, and an open dialog, keep their own Esc and arrows.
    if (menuOpen() && id !== "goto" && id !== "help") return;
    // A focused button or link keeps its own Enter and Space.
    const control = target?.closest("button, a, summary, .q-checkbox, .q-radio, .q-toggle");
    if (control && (event.key === "Enter" || event.key === " ") && !event.ctrlKey) return;
    if (id === "accept") {
      const form = target?.closest<HTMLFormElement>("form[data-accept]");
      if (form) {
        swallow(event);
        if (decision.run) form.requestSubmit();
        return;
      }
    }
    const action = available(target, dialog)[id];
    if (!action) return;
    swallow(event);
    if (decision.run) action.run();
  };
  const onKeyup = (event: KeyboardEvent) => void held.delete(event.code);
  const onBlur = () => held.clear();
  window.addEventListener("keydown", onKeydown, true);
  window.addEventListener("keyup", onKeyup, true);
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("keyup", onKeyup, true);
    window.removeEventListener("blur", onBlur);
  };
}
