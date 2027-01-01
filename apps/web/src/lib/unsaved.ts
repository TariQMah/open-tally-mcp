/** Forms that hold something the user typed and did not save. An update waits for them. */
import { onBeforeUnmount, shallowRef } from "vue";

const forms = shallowRef<readonly (() => boolean)[]>([]);

export function addUnsaved(dirty: () => boolean): () => void {
  forms.value = [...forms.value, dirty];
  return () => {
    forms.value = forms.value.filter((item) => item !== dirty);
  };
}

/** For a component: counts while it is on screen. */
export function useUnsaved(dirty: () => boolean): void {
  onBeforeUnmount(addUnsaved(dirty));
}

export const anyUnsaved = (): boolean => forms.value.some((dirty) => dirty());
