import { onBeforeUnmount, onMounted } from "vue";

/** Runs `work` now and every few seconds while the page is in front, never two at once. */
export function usePolling(work: () => Promise<unknown>, seconds: number): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let running = false;

  async function tick(): Promise<void> {
    if (running) return;
    running = true;
    clearTimeout(timer);
    try {
      if (!document.hidden) await work();
    } finally {
      running = false;
      if (!stopped) timer = setTimeout(tick, seconds * 1000);
    }
  }
  const onVisible = () => {
    if (!document.hidden) void tick();
  };

  onMounted(() => {
    document.addEventListener("visibilitychange", onVisible);
    void tick();
  });
  onBeforeUnmount(() => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  });
}
