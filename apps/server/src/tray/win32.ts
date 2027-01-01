/** The few Windows functions the icon needs. Loaded only when asked, so other systems can import. */
import { dlopen } from "bun:ffi";

export function loadWin32() {
  const user32 = dlopen("user32.dll", {
    RegisterClassExW: { args: ["ptr"], returns: "u16" },
    CreateWindowExW: {
      args: ["u32", "ptr", "ptr", "u32", "i32", "i32", "i32", "i32", "u64", "u64", "u64", "u64"],
      returns: "u64",
    },
    DestroyWindow: { args: ["u64"], returns: "i32" },
    DefWindowProcW: { args: ["u64", "u32", "u64", "i64"], returns: "i64" },
    PeekMessageW: { args: ["ptr", "u64", "u32", "u32", "u32"], returns: "i32" },
    TranslateMessage: { args: ["ptr"], returns: "i32" },
    DispatchMessageW: { args: ["ptr"], returns: "i64" },
    PostMessageW: { args: ["u64", "u32", "u64", "i64"], returns: "i32" },
    FindWindowW: { args: ["ptr", "ptr"], returns: "u64" },
    RegisterWindowMessageW: { args: ["ptr"], returns: "u32" },
    CreatePopupMenu: { args: [], returns: "u64" },
    AppendMenuW: { args: ["u64", "u32", "u64", "ptr"], returns: "i32" },
    SetMenuDefaultItem: { args: ["u64", "u32", "u32"], returns: "i32" },
    TrackPopupMenu: {
      args: ["u64", "u32", "i32", "i32", "i32", "u64", "u64"],
      returns: "i32",
    },
    DestroyMenu: { args: ["u64"], returns: "i32" },
    EndMenu: { args: [], returns: "i32" },
    SetForegroundWindow: { args: ["u64"], returns: "i32" },
    AllowSetForegroundWindow: { args: ["u32"], returns: "i32" },
    SetTimer: { args: ["u64", "u64", "u32", "u64"], returns: "u64" },
    KillTimer: { args: ["u64", "u64"], returns: "i32" },
    CreateIconFromResourceEx: {
      args: ["ptr", "u32", "i32", "u32", "i32", "i32", "u32"],
      returns: "u64",
    },
    DestroyIcon: { args: ["u64"], returns: "i32" },
    DrawIconEx: {
      args: ["u64", "i32", "i32", "u64", "i32", "i32", "u32", "u64", "u32"],
      returns: "i32",
    },
    SetThreadDpiAwarenessContext: { args: ["i64"], returns: "u64" },
    GetDpiForWindow: { args: ["u64"], returns: "u32" },
    GetSystemMetricsForDpi: { args: ["i32", "u32"], returns: "i32" },
  }).symbols;

  const shell32 = dlopen("shell32.dll", {
    Shell_NotifyIconW: { args: ["u32", "ptr"], returns: "i32" },
  }).symbols;

  const gdi32 = dlopen("gdi32.dll", {
    CreateCompatibleDC: { args: ["u64"], returns: "u64" },
    CreateDIBSection: { args: ["u64", "ptr", "u32", "ptr", "u64", "u32"], returns: "u64" },
    SelectObject: { args: ["u64", "u64"], returns: "u64" },
    DeleteObject: { args: ["u64"], returns: "i32" },
    DeleteDC: { args: ["u64"], returns: "i32" },
  }).symbols;

  const kernel32 = dlopen("kernel32.dll", {
    GetModuleHandleW: { args: ["u64"], returns: "u64" },
    CreateMutexW: { args: ["u64", "i32", "ptr"], returns: "u64" },
    WaitForSingleObject: { args: ["u64", "u32"], returns: "u32" },
  }).symbols;

  return { user32, shell32, gdi32, kernel32 };
}

export type Win32 = ReturnType<typeof loadWin32>;

/** UTF-16 with the closing zero, as Windows expects text. */
export const wide = (text: string): Uint8Array =>
  new Uint8Array(Buffer.from(`${text}\0`, "utf16le"));
