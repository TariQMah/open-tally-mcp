/** Sign-in links, web sessions, the MCP token and the approval PIN. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { PinResetRecordSchema, type PinRequest, type PinResetRecord } from "@otm/shared";
import { z } from "zod";

import type { Db } from "./db/open.ts";
import type { SecretStore } from "./store/secrets.ts";

export const SESSION_SECONDS = 7 * 24 * 60 * 60;
const CODE_MS = 2 * 60 * 1000;
const MAX_CODES = 20;
const PIN_TRIES = 5;
/** The first lock. Each further round of wrong tries doubles it, up to the longest. */
const PIN_LOCK_MS = 15 * 60 * 1000;
const PIN_LONGEST_LOCK_MS = 24 * 60 * 60 * 1000;
/** How often Windows may be asked to confirm a PIN reset: a wrong password counts in Windows. */
const RESET_PROMPTS = 3;
const RESET_WINDOW_MS = 15 * 60 * 1000;

export const newToken = (): string => randomBytes(32).toString("base64url");
const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

export const sameSecret = (given: string, expected: string): boolean =>
  timingSafeEqual(digest(given), digest(expected));

export class PinError extends Error {
  constructor(
    readonly status: 403 | 409 | 429,
    message: string,
  ) {
    super(message);
    this.name = "PinError";
  }
}

const AttemptsSchema = z.object({
  count: z.int(),
  lockedUntil: z.number(),
  /** Locks since the last correct PIN. Absent in data from before this was counted. */
  locks: z.int().nonnegative().default(0),
});

const PromptsSchema = z.array(z.number());

/** "15 minutes", or from two hours on "3 hours". */
function wait(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes >= 120) return `${Math.ceil(minutes / 60)} hours`;
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export class Auth {
  /** Unused sign-in codes (hashed) and when they expire. */
  #codes = new Map<string, number>();
  readonly mcpToken: string;

  constructor(
    private readonly db: Db,
    private readonly secrets: SecretStore,
    private readonly now: () => number = Date.now,
  ) {
    // Both tokens and sign-ins last only as long as the program, so that one that got out is
    // soon worth nothing. The bridge reads the new MCP token from the app's own file.
    this.mcpToken = newToken();
    secrets.remove("mcp_token");
    db.sqlite.query("DELETE FROM sessions").run();
  }

  verifyMcpToken = (token: string): boolean => sameSecret(token, this.mcpToken);

  /** A code for one sign-in, valid for two minutes. */
  createCode(): string {
    const code = newToken();
    this.#codes.set(digest(code).toString("hex"), this.now() + CODE_MS);
    for (const key of [...this.#codes.keys()].slice(0, -MAX_CODES)) this.#codes.delete(key);
    return code;
  }

  /** Exchanges a code for a new session, or returns `null`. */
  signIn(code: string): string | null {
    const key = digest(code).toString("hex");
    const expires = this.#codes.get(key);
    this.#codes.delete(key);
    if (expires === undefined || expires < this.now()) return null;
    const session = newToken();
    this.db.sqlite.query("DELETE FROM sessions WHERE expires_at < ?").run(this.now());
    this.db.sqlite
      .query("INSERT INTO sessions (hash, expires_at) VALUES (?, ?)")
      .run(digest(session).toString("hex"), this.now() + SESSION_SECONDS * 1000);
    return session;
  }

  isSignedIn(session: string | undefined): boolean {
    if (!session) return false;
    return (
      this.db.sqlite
        .query("SELECT 1 FROM sessions WHERE hash = ? AND expires_at >= ?")
        .get(digest(session).toString("hex"), this.now()) !== null
    );
  }

  get pinEnabled(): boolean {
    return this.secrets.get("pin_hash") !== null;
  }

  /** Passes when no PIN is set. Five wrong tries lock the PIN, each time for longer. */
  async requirePin(pin: string | undefined): Promise<void> {
    const hash = this.secrets.get("pin_hash");
    if (hash === null) return;
    if (pin === undefined) throw new PinError(403, "Enter the approval PIN.");
    const attempts = this.#attempts();
    if (attempts.lockedUntil > this.now()) {
      const left = wait(attempts.lockedUntil - this.now());
      throw new PinError(429, `Too many wrong PINs. Try again in ${left}.`);
    }
    // Counted before checking, so many requests at once cannot get extra tries.
    const count = attempts.count + 1;
    const locked = count >= PIN_TRIES;
    this.secrets.set(
      "pin_attempts",
      JSON.stringify({
        count: locked ? 0 : count,
        lockedUntil: locked
          ? this.now() + Math.min(PIN_LOCK_MS * 2 ** attempts.locks, PIN_LONGEST_LOCK_MS)
          : 0,
        locks: attempts.locks + (locked ? 1 : 0),
      }),
    );
    if (!(await Bun.password.verify(pin, hash))) throw new PinError(403, "The PIN is not right.");
    this.secrets.remove("pin_attempts");
  }

  /** Sets, changes or removes the PIN. An existing one must be given. */
  async changePin({ currentPin, newPin }: PinRequest): Promise<void> {
    const before = this.secrets.get("pin_hash");
    await this.requirePin(currentPin);
    const hash = newPin === null ? null : await Bun.password.hash(newPin);
    // Another request may have set a PIN while this one was being worked out.
    if (this.secrets.get("pin_hash") !== before) {
      throw new PinError(403, "The PIN was changed in the meantime. Try again.");
    }
    if (hash === null) this.secrets.remove("pin_hash");
    else this.secrets.set("pin_hash", hash);
  }

  /** Changes whenever the PIN does; `null` without one. */
  pinStamp(): string | null {
    return this.secrets.get("pin_hash");
  }

  /** Counts a request for the Windows box, and refuses when there were too many. */
  countResetPrompt(): void {
    const since = this.now() - RESET_WINDOW_MS;
    const stored = this.#read("pin_reset_prompts");
    const recent = (stored === null ? [] : PromptsSchema.parse(JSON.parse(stored))).filter(
      (at) => at > since,
    );
    const first = recent[0];
    if (first !== undefined && recent.length >= RESET_PROMPTS) {
      const left = wait(first - since);
      throw new PinError(429, `Windows was asked too often. Try again in ${left}.`);
    }
    this.#write("pin_reset_prompts", JSON.stringify([...recent, this.now()]));
  }

  /** Only after Windows has confirmed the user (`windows-confirm/`). Leaves a record. */
  removeForgottenPin(directWriteTurnedOff: boolean): void {
    this.db.sqlite.transaction(() => {
      this.secrets.remove("pin_hash");
      this.secrets.remove("pin_attempts");
      const record: PinResetRecord = {
        at: new Date(this.now()).toISOString(),
        directWriteTurnedOff,
        seen: false,
      };
      this.#write("pin_reset", JSON.stringify(record));
    })();
  }

  /** The last reset, if there ever was one. */
  lastReset(): PinResetRecord | null {
    const stored = this.#read("pin_reset");
    return stored === null ? null : PinResetRecordSchema.parse(JSON.parse(stored));
  }

  /** The notice was read. The record itself stays. */
  markResetSeen(): void {
    const record = this.lastReset();
    if (record) this.#write("pin_reset", JSON.stringify({ ...record, seen: true }));
  }

  // Kept with the other secrets, under names that only this class uses.
  #read(name: string): string | null {
    const row = this.db.sqlite
      .query<{ value: string }, [string]>("SELECT value FROM secrets WHERE name = ?")
      .get(name);
    return row?.value ?? null;
  }

  #write(name: string, value: string): void {
    this.db.sqlite
      .query(
        "INSERT INTO secrets (name, value) VALUES (?, ?) " +
          "ON CONFLICT (name) DO UPDATE SET value = excluded.value",
      )
      .run(name, value);
  }

  #attempts(): z.infer<typeof AttemptsSchema> {
    const stored = this.secrets.get("pin_attempts");
    if (stored === null) return { count: 0, lockedUntil: 0, locks: 0 };
    return AttemptsSchema.parse(JSON.parse(stored));
  }
}
