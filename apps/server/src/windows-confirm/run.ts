/**
 * The `confirm-windows` command: asks whoever is at the PC whether to go on, then to show that they
 * are the Windows user the app runs as, and prints the answer. It changes nothing. The app starts it and reads its
 * output; started by hand, it only prints to whoever started it.
 */
import type { Answer } from "./answer.ts";
import { askHello } from "./hello.ts";
import { askPassword } from "./password.ts";
import { askFirst } from "./question.ts";
import { loadWin32, wide, type Win32 } from "./win32.ts";

export const TITLE = "Open Tally MCP";
export const MESSAGE = "Confirm it is you, to reset the approval PIN.";
/**
 * For the question and Windows Hello together. The app ends this process a little later, should a
 * box still be open.
 */
export const OWN_LIMIT_MS = 110_000;

const WS_POPUP = 0x8000_0000;
const WS_VISIBLE = 0x1000_0000;
/** On top of other windows, and not on the taskbar. */
const EX_STYLE = 0x8 | 0x80;

/** An empty window in the middle of the screen, for Windows to place its prompt over. */
function anchor(win32: Win32): bigint {
  const x = Math.trunc(win32.user32.GetSystemMetrics(0) / 2);
  const y = Math.trunc(win32.user32.GetSystemMetrics(1) / 2);
  const window = BigInt(
    win32.user32.CreateWindowExW(
      EX_STYLE,
      wide("STATIC"),
      wide(TITLE),
      WS_POPUP + WS_VISIBLE,
      x,
      y,
      0,
      0,
      0n,
      0n,
      0n,
      0n,
    ),
  );
  win32.user32.SetForegroundWindow(window);
  return window;
}

export interface Steps {
  /** The Yes or No box. */
  question(): boolean;
  /** `null` when Hello cannot be used here. */
  hello(limitMs: number): Promise<Answer | null>;
  password(): Answer;
}

/** The order of the boxes. Nothing more is shown unless the question was answered Yes. */
export async function confirmSteps(steps: Steps, now: () => number = Date.now): Promise<Answer> {
  const end = now() + OWN_LIMIT_MS;
  if (!steps.question()) return "cancelled";
  return (await steps.hello(Math.max(0, end - now()))) ?? steps.password();
}

async function ask(): Promise<Answer> {
  if (process.platform !== "win32") return "not_possible";
  const win32 = loadWin32();
  win32.combase.RoInitialize(0);
  const window = anchor(win32);
  const message = new Uint8Array(48); // MSG
  const pump = (): void => {
    while (win32.user32.PeekMessageW(message, 0n, 0, 0, 1)) {
      win32.user32.TranslateMessage(message);
      win32.user32.DispatchMessageW(message);
    }
  };
  try {
    return await confirmSteps({
      question: () => askFirst(win32, window, TITLE),
      hello: (limitMs) => askHello(win32, window, MESSAGE, limitMs, pump),
      password: () => askPassword(win32, window, TITLE, MESSAGE),
    });
  } finally {
    win32.user32.DestroyWindow(window);
  }
}

export async function runWindowsConfirm(): Promise<void> {
  let answer: Answer = "failed";
  try {
    answer = await ask();
  } catch {
    // Nothing of what went wrong is printed: it might come from near the password.
  }
  await Bun.write(Bun.stdout, `${JSON.stringify({ answer })}\n`);
}
