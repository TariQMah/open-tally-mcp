/** A short message about a key press, shown at the foot of the page and read aloud. */
import { ref } from "vue";

export const announcement = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

export function announce(text: string): void {
  announcement.value = text;
  clearTimeout(timer);
  timer = setTimeout(() => (announcement.value = ""), 6000);
}
