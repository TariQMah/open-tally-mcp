import { onBeforeUnmount, onMounted } from "vue";

import { addLayer, type Layer } from "../lib/commands.ts";

/** Gives this part of the page its keys for as long as it is shown. */
export function useLayer(layer: Layer): void {
  let remove = () => {};
  onMounted(() => (remove = addLayer(layer)));
  onBeforeUnmount(() => remove());
}
