/** A dialog's confirm key or button does nothing until the dialog has been seen. */
import { watch } from "vue";

import { guard } from "../lib/keys.ts";

export function useConfirmGuard(open: () => boolean): () => boolean {
  let openedAt = Infinity;
  watch(open, (now) => (openedAt = now ? guard.now() : Infinity), { immediate: true });
  return () => guard.mayConfirm(openedAt);
}
