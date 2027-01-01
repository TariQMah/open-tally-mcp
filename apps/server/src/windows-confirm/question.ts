/**
 * The first box: a plain Yes or No before Windows Hello or the password. Windows Hello may accept a
 * face as soon as its prompt opens, so this is what a program that can only use the web page cannot
 * get past.
 */
import { wide, type Win32 } from "./win32.ts";

export const QUESTION =
  "Reset the approval PIN of Open Tally MCP?\n\nChoose No if you did not ask for this.";

const MB_YESNO = 0x4;
const MB_ICONWARNING = 0x30;
/** No is the default, so that Enter and Space do not say Yes. */
const MB_DEFBUTTON2 = 0x100;
const MB_SETFOREGROUND = 0x1_0000;
const MB_TOPMOST = 0x4_0000;
export const STYLE = MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2 | MB_SETFOREGROUND | MB_TOPMOST;
export const IDYES = 6;
/**
 * The letter Y also presses Yes. Someone typing when the box appears has not read it, so a Yes
 * that comes sooner than this does not count.
 */
export const TOO_QUICK_MS = 1500;

export const saidYes = (button: number, afterMs: number): boolean =>
  button === IDYES && afterMs >= TOO_QUICK_MS;

/** Returns when the box is answered. `false` for anything but a considered Yes. */
export function askFirst(win32: Win32, window: bigint, title: string): boolean {
  const shownAt = performance.now();
  const button = win32.user32.MessageBoxW(window, wide(QUESTION), wide(title), STYLE);
  return saidYes(button, performance.now() - shownAt);
}
