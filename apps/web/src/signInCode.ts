/**
 * Takes the one-time code out of the address before anything else reads the address.
 * Must be the first import of main.ts.
 */
function take(): string | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const code = params.get("code");
  if (code !== null) history.replaceState(history.state, "", location.pathname + location.search);
  return code;
}

export const signInCode = take();

/** The app may open a new code in a tab that is already open. */
export function onNewSignInCode(listener: (code: string) => void): void {
  addEventListener("hashchange", () => {
    const code = take();
    if (code !== null) listener(code);
  });
}
