/** When to look for an update, when to install it, and what to tell the web page. */
import type { UpdateState, UpdateStatus } from "@otm/shared";

import { REPOSITORY } from "./build.ts";
import {
  clearInstalling,
  markInstalling,
  readPreferences,
  readState,
  writePreferences,
  writeState,
  type Preferences,
} from "./files.ts";

export interface Engine {
  /** The newest version on offer, or `null` when there is none newer. */
  check(): Promise<string | null>;
  /** Downloads and checks the version last found. */
  download(): Promise<void>;
  /** Starts Velopack's updater, which waits for this process to end. Returns its process id. */
  install(): number;
  /** Removes what earlier updates left behind. */
  tidy(): void;
}

/** The download was complete but must not be installed. */
export class RefusedUpdate extends Error {
  constructor(reason: string) {
    super(`The update was not installed. ${reason}`);
    this.name = "RefusedUpdate";
  }
}

/** A request from the user that cannot be done now. */
export class UpdateBlocked extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpdateBlocked";
  }
}

export interface UpdaterOptions {
  /** `null` when this copy cannot update itself (from source, or not installed). */
  engine: Engine | null;
  version: string;
  dataDir: string;
  /** Whether a change is being sent to Tally now. */
  posting(): Promise<boolean>;
  /**
   * Refuses new changes and waits for those already accepted to finish, however long they take.
   * Returns how to accept changes again.
   */
  holdChanges(): Promise<() => void>;
  /** Stops the program, after the replies on their way have left. */
  stop(): void;
  startAtLogin(on: boolean): Promise<boolean>;
  note?(message: string): void;
  now?(): number;
}

/** A change made in the web page, or an open form, holds an update back this long. */
export const EDITING_MS = 5 * 60 * 1000;

export class Updater {
  readonly #options: UpdaterOptions;
  #state: UpdateState = "not_checked";
  #newVersion: string | null = null;
  #message = "Updates have not been checked yet.";
  #checkedAt: string | null = null;
  #editedAt = Number.NEGATIVE_INFINITY;
  #busy: Promise<void> | null = null;

  constructor(options: UpdaterOptions) {
    this.#options = options;
  }

  #now(): number {
    return (this.#options.now ?? Date.now)();
  }

  /** At start: find out how the last install went. */
  recover(): void {
    const { dataDir, engine, version } = this.#options;
    if (!engine) return;
    const state = readState(dataDir);
    clearInstalling(dataDir);
    if (state.installing === version) {
      writeState(dataDir, {});
      this.#options.note?.(`Updated to version ${version}.`);
    } else if (state.installing !== undefined) {
      writeState(dataDir, { failed: state.installing });
      this.#fail(
        state.installing,
        `Version ${state.installing} could not be installed. This version still works. ` +
          "Choose Install and restart to try again.",
      );
    }
    engine.tidy();
  }

  status(): UpdateStatus {
    const { engine, dataDir, version } = this.#options;
    const shown = this.#newVersion ?? version;
    return {
      supported: engine !== null,
      state: this.#state,
      currentVersion: version,
      newVersion: this.#newVersion,
      releaseNotesUrl: `${REPOSITORY}/releases/tag/v${encodeURIComponent(shown)}`,
      message: engine ? this.#message : "This copy does not update itself.",
      checkedAt: this.#checkedAt,
      ...readPreferences(dataDir),
    };
  }

  async setPreferences(change: Partial<Preferences>): Promise<void> {
    const { dataDir, startAtLogin } = this.#options;
    const next = { ...readPreferences(dataDir), ...change };
    if (change.startAtLogin !== undefined && !(await startAtLogin(change.startAtLogin))) {
      throw new UpdateBlocked("Windows did not accept the change to starting at sign-in.");
    }
    writePreferences(dataDir, next);
  }

  /** The user is filling in a form, or has just changed something. */
  editing(): void {
    this.#editedAt = this.#now();
  }

  /**
   * Looks for a newer version and, with automatic updates on, downloads it. `asked` is the user's
   * own request, which also downloads with automatic updates off, and retries a failed version.
   */
  check(asked = false): Promise<void> {
    this.#busy ??= this.#check(asked).finally(() => {
      this.#busy = null;
    });
    return this.#busy;
  }

  async #check(asked: boolean): Promise<void> {
    const { engine, dataDir, version } = this.#options;
    // A downloaded update waits as it is. Anything newer is found after it is installed.
    if (!engine || this.#state === "ready" || this.#state === "installing") return;
    let found: string | null = null;
    try {
      this.#state = "checking";
      this.#message = "Checking for updates.";
      found = await engine.check();
      this.#checkedAt = new Date(this.#now()).toISOString();
      // Never back to an older version, whatever the feed says.
      if (found === null || Bun.semver.order(found, version) <= 0) {
        this.#state = "up_to_date";
        this.#newVersion = null;
        this.#message = "You have the latest version.";
        return;
      }
      this.#newVersion = found;
      if (!asked && readState(dataDir).failed === found) {
        this.#fail(
          found,
          `Version ${found} could not be installed. Choose Install and restart to retry.`,
        );
        return;
      }
      if (!asked && !readPreferences(dataDir).autoUpdate) {
        this.#state = "available";
        this.#message = `Version ${found} is available.`;
        return;
      }
      this.#state = "downloading";
      this.#message = `Downloading version ${found}.`;
      await engine.download();
      this.#state = "ready";
      this.#message = `Version ${found} is ready to install.`;
    } catch (failure) {
      this.#options.note?.(
        `Update failed: ${failure instanceof Error ? failure.message : "unknown"}`,
      );
      if (failure instanceof RefusedUpdate) this.#fail(found, failure.message);
      else if (found === null) {
        this.#fail(null, "Could not check for updates. Check the internet connection.");
      } else {
        this.#fail(
          found,
          `Version ${found} could not be downloaded. It will be tried again later.`,
        );
      }
    }
  }

  #fail(version: string | null, message: string): void {
    this.#state = "failed";
    this.#newVersion = version;
    this.#message = message;
  }

  /** Installs a downloaded update if nothing would be disturbed. Called often. */
  async installWhenSafe(): Promise<void> {
    if (this.#state !== "ready" || !readPreferences(this.#options.dataDir).autoUpdate) return;
    if (this.#now() - this.#editedAt < EDITING_MS) return;
    await this.#install();
  }

  /** "Install and restart": the user's own request, so an open form does not hold it back. */
  async updateNow(): Promise<void> {
    if (!this.#options.engine) throw new UpdateBlocked("This copy does not update itself.");
    // Waits for a check already running, which may not be downloading.
    await this.#busy;
    if (this.#state !== "ready") await this.check(true);
    if (this.#state !== "ready") return;
    if (!(await this.#install())) {
      throw new UpdateBlocked("A change is being sent to Tally. Try again when it has finished.");
    }
  }

  /** `false` when a change to Tally is in the way. */
  async #install(): Promise<boolean> {
    const { engine, dataDir } = this.#options;
    const version = this.#newVersion;
    if (!engine || version === null) return false;
    if (await this.#options.posting()) return false;
    // Another call may have started the install while this one waited.
    if (this.#state !== "ready") return true;
    this.#state = "installing";
    this.#message = `Installing version ${version}. This takes a few seconds.`;
    // Velopack's updater waits only a minute for this process and then ends it, so it is not
    // started until nothing is being sent to Tally and nothing new can be.
    let release: (() => void) | undefined;
    try {
      release = await this.#options.holdChanges();
      writeState(dataDir, { installing: version });
      markInstalling(dataDir, engine.install());
    } catch (failure) {
      release?.();
      writeState(dataDir, { failed: version });
      this.#options.note?.(
        `Install failed: ${failure instanceof Error ? failure.message : "unknown"}`,
      );
      this.#fail(version, "The update could not be installed. This version still works.");
      return true;
    }
    this.#options.stop();
    return true;
  }
}
