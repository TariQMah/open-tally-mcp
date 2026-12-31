/** Small things the whole page shares. */
import { ref, watch } from "vue";

export const gotoOpen = ref(false);
export const helpOpen = ref(false);

export const keyHints = ref(globalThis.localStorage?.getItem("keyHints") !== "off");
watch(keyHints, (on) => {
  localStorage.setItem("keyHints", on ? "on" : "off");
  document.body.classList.toggle("no-keys", !on);
});
