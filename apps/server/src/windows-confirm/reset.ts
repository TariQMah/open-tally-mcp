/** Resetting a forgotten approval PIN, once Windows has confirmed who is asking. */
import type { Mode, Settings } from "@otm/shared";

import { PinError, type Auth } from "../auth.ts";
import type { SettingsStore } from "../store/settings.ts";
import type { Answer } from "./answer.ts";
import type { Confirm } from "./ask.ts";

const UNCHANGED = "The PIN is unchanged.";

const REFUSALS: Record<Exclude<Answer, "confirmed">, [403 | 429, string]> = {
  cancelled: [403, `The reset was cancelled on the computer. ${UNCHANGED}`],
  wrong: [403, `Windows did not accept that password. ${UNCHANGED}`],
  other_account: [
    403,
    `That is another Windows account. Use the one you are signed in with. ${UNCHANGED}`,
  ],
  no_password: [
    403,
    "No password was entered. If your Windows account has no password, Windows cannot confirm " +
      "that it is you: set a password or Windows Hello in Windows Settings, under Accounts, " +
      `then try again. ${UNCHANGED}`,
  ],
  locked: [429, `Windows has stopped accepting tries for a while. Try again later. ${UNCHANGED}`],
  restricted: [
    403,
    "Windows will not confirm this account. Check that its password has not expired and try " +
      `again, or ask whoever manages this PC. ${UNCHANGED}`,
  ],
  not_possible: [403, `This computer cannot confirm who you are. ${UNCHANGED}`],
  timed_out: [403, `The Windows box was open too long and was closed. ${UNCHANGED}`],
  failed: [
    403,
    `Windows could not confirm that it is you. ${UNCHANGED} If your Windows account has no ` +
      "password, set one or set up Windows Hello first.",
  ],
};

const strict = (mode: Mode): Mode => (mode === "direct" ? "approval" : mode);

/** The settings with Direct Write turned back into Write after Approval, everywhere. */
function withoutDirectWrite(settings: Settings): Pick<Settings, "mode" | "companyModes"> | null {
  const companies = Object.entries(settings.companyModes);
  if (settings.mode !== "direct" && !companies.some(([, mode]) => mode === "direct")) return null;
  return {
    mode: strict(settings.mode),
    companyModes: Object.fromEntries(companies.map(([name, mode]) => [name, strict(mode)])),
  };
}

export class PinReset {
  #asking = false;

  constructor(
    private readonly auth: Auth,
    private readonly settings: SettingsStore,
    private readonly confirm: Confirm,
    /** Closes an open box when the app stops. */
    private readonly closing?: AbortSignal,
  ) {}

  /** Removes the PIN and its lock, and turns Direct Write off. Throws `PinError` otherwise. */
  async reset(): Promise<void> {
    const before = this.auth.pinStamp();
    if (before === null) throw new PinError(409, "No PIN is set.");
    if (this.#asking) {
      throw new PinError(409, "A Windows box is already open. Look for it on this computer.");
    }
    this.auth.countResetPrompt();
    this.#asking = true;
    let answer: Answer;
    try {
      answer = await this.confirm(this.closing);
    } finally {
      this.#asking = false;
    }
    if (answer !== "confirmed") throw new PinError(...REFUSALS[answer]);
    if (this.auth.pinStamp() !== before) {
      throw new PinError(409, "The PIN was changed in the meantime, so it was not reset.");
    }
    // First, so that the PIN stays should this fail.
    const stricter = withoutDirectWrite(this.settings.get());
    if (stricter) this.settings.update(stricter);
    this.auth.removeForgottenPin(stricter !== null);
  }
}
