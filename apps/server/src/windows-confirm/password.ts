/**
 * The Windows password, asked for in Windows' own box and checked by Windows with `LogonUserW`.
 * It stays in byte buffers that are cleared: it never becomes a string, and never leaves this
 * process.
 */
import { ptr, toArrayBuffer, type Pointer } from "bun:ffi";

import type { Answer } from "./answer.ts";
import { fromWide, wide, type Win32 } from "./win32.ts";

const NAME_SAM_COMPATIBLE = 2;
/** The box asks for a name and a password, and returns them as typed. */
const CREDUIWIN_GENERIC = 0x1;
const CANCELLED = 1223;
/** What a sign-in at this PC uses. It also works for a work account that is away from its server. */
const LOGON_INTERACTIVE = 2;
const TOKEN_QUERY = 0x8;
const TOKEN_USER = 1;
/** In characters. */
const LONGEST = 512;

const LOGON_ERRORS: Record<number, Answer> = {
  1326: "wrong", // ERROR_LOGON_FAILURE
  1327: "restricted", // ERROR_ACCOUNT_RESTRICTION
  1328: "restricted", // outside the allowed hours
  1330: "restricted", // the password has expired
  1331: "restricted", // the account is turned off
  1385: "restricted", // this kind of sign-in is not allowed
  1907: "restricted", // the password must be changed first
  1909: "locked", // ERROR_ACCOUNT_LOCKED_OUT
};

/** This account's name as `PC\name` or `DOMAIN\name`. */
export function ownName(win32: Win32): string {
  const name = new Uint8Array(LONGEST * 2);
  const size = new Uint32Array([LONGEST]);
  return win32.secur32.GetUserNameExW(NAME_SAM_COMPATIBLE, name, size) ? fromWide(name) : "";
}

/**
 * The name and domain for `LogonUserW`. A Microsoft account signs in by e-mail address under the
 * domain `MicrosoftAccount`; a work account's address stands alone.
 */
export function logonName(
  typed: string,
  own: string,
  computer: string,
): { user: string; domain: string | null } {
  const slash = typed.indexOf("\\");
  if (slash >= 0) return { domain: typed.slice(0, slash), user: typed.slice(slash + 1) };
  const ownDomain = own.split("\\")[0] ?? "";
  const local = ownDomain.toLowerCase() === computer.toLowerCase();
  if (typed.includes("@")) return { user: typed, domain: local ? "MicrosoftAccount" : null };
  return { user: typed, domain: ownDomain };
}

/** The security identifier of the account a token belongs to, as a buffer that holds it. */
function userOf(win32: Win32, token: bigint): Uint8Array | null {
  const info = new Uint8Array(256);
  const needed = new Uint32Array(1);
  const ok = win32.advapi32.GetTokenInformation(token, TOKEN_USER, info, info.length, needed);
  // TOKEN_USER starts with a pointer to the identifier, which lies inside the same buffer.
  return ok ? info : null;
}

const sidAddress = (info: Uint8Array): Pointer =>
  Number(new DataView(info.buffer).getBigUint64(0, true)) as Pointer;

/** `true` when the token is the account this process runs as. */
export function isOwnToken(win32: Win32, token: bigint): boolean {
  const mine = new BigUint64Array(1);
  const process = win32.kernel32.GetCurrentProcess();
  if (!win32.advapi32.OpenProcessToken(BigInt(process), TOKEN_QUERY, mine)) return false;
  const a = userOf(win32, mine[0] ?? 0n);
  const b = userOf(win32, token);
  win32.kernel32.CloseHandle(mine[0] ?? 0n);
  if (a === null || b === null) return false;
  return win32.advapi32.EqualSid(sidAddress(a), sidAddress(b)) !== 0;
}

/** Checks one name and password. `password` is UTF-16 with its closing zero. */
export function checkPassword(win32: Win32, typed: string, password: Uint8Array): Answer {
  if ((password[0] ?? 0) === 0 && (password[1] ?? 0) === 0) return "no_password";
  const own = ownName(win32);
  const { user, domain } = logonName(typed.trim(), own, process.env.COMPUTERNAME ?? "");
  const token = new BigUint64Array(1);
  const ok = win32.advapi32.LogonUserW(
    wide(user),
    domain === null ? null : wide(domain),
    password,
    LOGON_INTERACTIVE,
    0,
    token,
  );
  if (!ok) return LOGON_ERRORS[win32.kernel32.GetLastError()] ?? "failed";
  const same = isOwnToken(win32, token[0] ?? 0n);
  win32.kernel32.CloseHandle(token[0] ?? 0n);
  return same ? "confirmed" : "other_account";
}

const address = (bytes: Uint8Array): bigint => BigInt(ptr(bytes));

/** The name filled in, in the form the box takes. */
function filledIn(win32: Win32, name: string): Uint8Array {
  const user = wide(name);
  const empty = wide("");
  const size = new Uint32Array(1);
  win32.credui.CredPackAuthenticationBufferW(0, user, empty, null, size);
  const packed = new Uint8Array(size[0] ?? 0);
  if (!win32.credui.CredPackAuthenticationBufferW(0, user, empty, packed, size)) {
    throw new Error("CredPackAuthenticationBufferW failed");
  }
  return packed;
}

/** Shows Windows' box once and checks what was entered. Returns when the box is closed. */
export function askPassword(win32: Win32, window: bigint, title: string, message: string): Answer {
  const titleText = wide(title);
  const messageText = wide(message);
  const look = new Uint8Array(40); // CREDUI_INFOW
  const fields = new DataView(look.buffer);
  fields.setUint32(0, look.length, true);
  fields.setBigUint64(8, window, true);
  fields.setBigUint64(16, address(messageText), true);
  fields.setBigUint64(24, address(titleText), true);

  const filled = filledIn(win32, ownName(win32));
  const authPackage = new Uint32Array(1);
  const out = new BigUint64Array(1);
  const outSize = new Uint32Array(1);
  const shown = win32.credui.CredUIPromptForWindowsCredentialsW(
    look,
    0,
    authPackage,
    filled,
    filled.length,
    out,
    outSize,
    null,
    CREDUIWIN_GENERIC,
  );
  if (shown === CANCELLED) return "cancelled";
  if (shown !== 0 || !out[0]) return "failed";

  const packed = Number(out[0]) as Pointer;
  const size = outSize[0] ?? 0;
  const name = new Uint8Array(LONGEST * 2);
  const domain = new Uint8Array(LONGEST * 2);
  const password = new Uint8Array(LONGEST * 2);
  try {
    const nameSize = new Uint32Array([LONGEST]);
    const domainSize = new Uint32Array([LONGEST]);
    const passwordSize = new Uint32Array([LONGEST]);
    const ok = win32.credui.CredUnPackAuthenticationBufferW(
      0,
      packed,
      size,
      name,
      nameSize,
      domain,
      domainSize,
      password,
      passwordSize,
    );
    if (!ok) return "failed";
    const inDomain = fromWide(domain);
    const typed = inDomain ? `${inDomain}\\${fromWide(name)}` : fromWide(name);
    return checkPassword(win32, typed, password);
  } finally {
    password.fill(0);
    new Uint8Array(toArrayBuffer(packed, 0, size)).fill(0);
    win32.ole32.CoTaskMemFree(packed);
  }
}
