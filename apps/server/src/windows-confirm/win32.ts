/** The Windows functions for the check. Loaded only when asked, so other systems can import. */
import { CFunction, dlopen, read, type FFIFunction, type Pointer } from "bun:ffi";

export function loadWin32() {
  const user32 = dlopen("user32.dll", {
    CreateWindowExW: {
      args: ["u32", "ptr", "ptr", "u32", "i32", "i32", "i32", "i32", "u64", "u64", "u64", "u64"],
      returns: "u64",
    },
    DestroyWindow: { args: ["u64"], returns: "i32" },
    SetForegroundWindow: { args: ["u64"], returns: "i32" },
    MessageBoxW: { args: ["u64", "ptr", "ptr", "u32"], returns: "i32" },
    GetSystemMetrics: { args: ["i32"], returns: "i32" },
    PeekMessageW: { args: ["ptr", "u64", "u32", "u32", "u32"], returns: "i32" },
    TranslateMessage: { args: ["ptr"], returns: "i32" },
    DispatchMessageW: { args: ["ptr"], returns: "i64" },
  }).symbols;

  // Each function on its own line of defence: `GetLastError` must be asked right after the call.
  const kernel32 = dlopen("kernel32.dll", {
    GetCurrentProcess: { args: [], returns: "u64" },
    CloseHandle: { args: ["u64"], returns: "i32" },
    GetLastError: { args: [], returns: "u32" },
  }).symbols;

  const advapi32 = dlopen("advapi32.dll", {
    LogonUserW: { args: ["ptr", "ptr", "ptr", "u32", "u32", "ptr"], returns: "i32" },
    OpenProcessToken: { args: ["u64", "u32", "ptr"], returns: "i32" },
    GetTokenInformation: { args: ["u64", "u32", "ptr", "u32", "ptr"], returns: "i32" },
    EqualSid: { args: ["ptr", "ptr"], returns: "i32" },
  }).symbols;

  const secur32 = dlopen("secur32.dll", {
    GetUserNameExW: { args: ["u32", "ptr", "ptr"], returns: "u8" },
  }).symbols;

  const credui = dlopen("credui.dll", {
    CredPackAuthenticationBufferW: { args: ["u32", "ptr", "ptr", "ptr", "ptr"], returns: "i32" },
    CredUIPromptForWindowsCredentialsW: {
      args: ["ptr", "u32", "ptr", "ptr", "u32", "ptr", "ptr", "ptr", "u32"],
      returns: "u32",
    },
    CredUnPackAuthenticationBufferW: {
      args: ["u32", "ptr", "u32", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr"],
      returns: "i32",
    },
  }).symbols;

  const ole32 = dlopen("ole32.dll", { CoTaskMemFree: { args: ["ptr"], returns: "void" } }).symbols;

  const combase = dlopen("combase.dll", {
    RoInitialize: { args: ["u32"], returns: "i32" },
    RoGetActivationFactory: { args: ["u64", "ptr", "ptr"], returns: "i32" },
    WindowsCreateString: { args: ["ptr", "u32", "ptr"], returns: "i32" },
    WindowsDeleteString: { args: ["u64"], returns: "i32" },
  }).symbols;

  return { user32, kernel32, advapi32, secur32, credui, ole32, combase };
}

export type Win32 = ReturnType<typeof loadWin32>;

/** UTF-16 with the closing zero, as Windows expects text. */
export const wide = (text: string): Uint8Array =>
  new Uint8Array(Buffer.from(`${text}\0`, "utf16le"));

/** The text up to the first zero. Not for passwords, which must never become a string. */
export function fromWide(bytes: Uint8Array): string {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("utf16le");
  return text.split("\0", 1)[0] ?? "";
}

/** A GUID as Windows lays it out in memory. */
export function guid(text: string): Uint8Array {
  const hex = Buffer.from(text.replaceAll("-", ""), "hex");
  hex.subarray(0, 4).reverse();
  hex.subarray(4, 6).reverse();
  hex.subarray(6, 8).reverse();
  return new Uint8Array(hex);
}

/** Calls method number `slot` of a COM object. Every method returns an HRESULT. */
export function method(
  object: Pointer,
  slot: number,
  args: NonNullable<FFIFunction["args"]>,
  ...values: (number | bigint | Uint8Array | BigUint64Array | Uint32Array)[]
): number {
  const table = read.ptr(object, 0) as Pointer;
  const call = CFunction({
    ptr: read.ptr(table, slot * 8) as Pointer,
    args: ["ptr", ...args],
    returns: "i32",
  });
  return Number(call(object, ...values));
}
