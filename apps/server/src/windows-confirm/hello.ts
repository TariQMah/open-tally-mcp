/**
 * Windows Hello, through `UserConsentVerifier`. It verifies the person signed in to this Windows
 * session, so there is no name to check. The methods are called by their place in each interface.
 */
import type { Pointer } from "bun:ffi";

import type { Answer } from "./answer.ts";
import { guid, method, wide, type Win32 } from "./win32.ts";

const CLASS = "Windows.Security.Credentials.UI.UserConsentVerifier";
const STATICS = "af4f3f91-564c-4ddc-b8b5-973447627c65";
const INTEROP = "39e050c3-4e74-441a-8dc0-b81104df949c";
const ASYNC_INFO = "00000036-0000-0000-c000-000000000046";
/** `IAsyncOperation<UserConsentVerificationResult>`. */
const OPERATION = "fd596ffd-2318-558f-9dbe-d21df43764a5";
const STARTED = 0;
const COMPLETED = 1;
/** Filled in before each call, so that only a value Windows wrote is believed. */
const UNSET = 0xffff_ffff;

/** A new COM object from a call that writes its address into the last argument. */
function object(call: (out: BigUint64Array) => number): Pointer | null {
  const out = new BigUint64Array(1);
  if (call(out) < 0 || !out[0]) return null;
  return Number(out[0]) as Pointer;
}

function text(win32: Win32, value: string): bigint {
  const out = new BigUint64Array(1);
  const chars = wide(value);
  if (win32.combase.WindowsCreateString(chars, value.length, out) < 0) {
    throw new Error("WindowsCreateString failed");
  }
  return out[0] ?? 0n;
}

function factory(win32: Win32, iid: string): Pointer | null {
  const name = text(win32, CLASS);
  const found = object((out) => win32.combase.RoGetActivationFactory(name, guid(iid), out));
  win32.combase.WindowsDeleteString(name);
  return found;
}

/** The result of a Windows operation, or `null` when it did not finish in time or failed. */
async function finish(
  operation: Pointer,
  deadline: number,
  pump: () => void,
): Promise<number | "timed_out" | null> {
  const info = object((out) => method(operation, 0, ["ptr", "ptr"], guid(ASYNC_INFO), out));
  if (info === null) return null;
  const status = new Uint32Array([UNSET]);
  for (;;) {
    pump();
    if (method(info, 7, ["ptr"], status) < 0) return null;
    if (status[0] !== STARTED) break;
    if (Date.now() > deadline) {
      method(info, 9, []); // Cancel, which closes the prompt.
      return "timed_out";
    }
    await Bun.sleep(50);
  }
  if (status[0] !== COMPLETED) return null;
  const result = new Uint32Array([UNSET]);
  if (method(operation, 8, ["ptr"], result) < 0 || result[0] === UNSET) return null;
  return result[0] ?? null;
}

/** Whether Windows Hello is set up for this user, without showing anything. */
export async function helloAvailability(win32: Win32, pump: () => void): Promise<number | null> {
  const statics = factory(win32, STATICS);
  if (statics === null) return null;
  const operation = object((out) => method(statics, 6, ["ptr"], out));
  if (operation === null) return null;
  const result = await finish(operation, Date.now() + 10_000, pump);
  return typeof result === "number" ? result : null;
}

/**
 * `null` when Hello cannot be used here (not set up, turned off, no such Windows version), so that
 * the password is asked for instead.
 */
export async function askHello(
  win32: Win32,
  window: bigint,
  message: string,
  limitMs: number,
  pump: () => void,
): Promise<Answer | null> {
  if ((await helloAvailability(win32, pump)) !== 0) return null;
  const interop = factory(win32, INTEROP);
  if (interop === null) return null;
  const shown = text(win32, message);
  const operation = object((out) =>
    method(interop, 6, ["u64", "u64", "ptr", "ptr"], window, shown, guid(OPERATION), out),
  );
  win32.combase.WindowsDeleteString(shown);
  if (operation === null) return null;
  const result = await finish(operation, Date.now() + limitMs, pump);
  switch (result) {
    case 0:
      return "confirmed";
    case 1: // No device.
    case 2: // Not set up.
    case 3: // Turned off by policy.
      return null;
    case 5: // Too many tries.
      return "locked";
    case 6:
      return "cancelled";
    case "timed_out":
      return "timed_out";
    default:
      return "failed";
  }
}
