/**
 * The background process keeps the icon's process running: it is started outside its process tree,
 * so the only sign of life is that it asks for the status. Silence means it has died, and it is
 * started again, waiting longer each time. After several quick deaths it is left alone: the program
 * works fully without an icon.
 */
export interface SupervisorOptions {
  launch(): void;
  note(message: string): void;
  now?(): number;
}

/** A new process has this long to ask for the first time. */
export const GRACE_MS = 20_000;
/** It asks every two seconds. */
export const STALE_MS = 12_000;
/** A process that lived less than this counts as a failure. */
export const SHORT_MS = 60_000;
export const MAX_FAILURES = 5;
const FIRST_WAIT_MS = 2000;

export class TraySupervisor {
  readonly #options: SupervisorOptions;
  #launchedAt = 0;
  #seenAt: number | null = null;
  #relaunchAt: number | null = null;
  #failures = 0;
  #running = false;

  constructor(options: SupervisorOptions) {
    this.#options = options;
  }

  #now(): number {
    return (this.#options.now ?? Date.now)();
  }

  start(): void {
    this.#running = true;
    this.#launch();
  }

  stop(): void {
    this.#running = false;
  }

  /** The icon asked for the status. */
  seen(): void {
    this.#seenAt = this.#now();
  }

  #launch(): void {
    this.#launchedAt = this.#now();
    this.#seenAt = null;
    this.#relaunchAt = null;
    try {
      this.#options.launch();
    } catch (failure) {
      this.#options.note(
        `The icon near the clock did not start (${failure instanceof Error ? failure.name : "error"}).`,
      );
    }
  }

  /** Called every few seconds. */
  tick(): void {
    if (!this.#running) return;
    const now = this.#now();
    if (this.#relaunchAt !== null) {
      if (now >= this.#relaunchAt) this.#launch();
      return;
    }
    const silent = this.#seenAt === null ? now - this.#launchedAt : now - this.#seenAt;
    if (silent < (this.#seenAt === null ? GRACE_MS : STALE_MS)) return;
    const lived = this.#seenAt === null ? 0 : this.#seenAt - this.#launchedAt;
    this.#failures = lived < SHORT_MS ? this.#failures + 1 : 0;
    if (this.#failures >= MAX_FAILURES) {
      this.#running = false;
      this.#options.note("The icon near the clock keeps stopping, so it was left off.");
      return;
    }
    this.#options.note("The icon near the clock stopped. It will be started again.");
    this.#relaunchAt = now + FIRST_WAIT_MS * 2 ** this.#failures;
  }
}
