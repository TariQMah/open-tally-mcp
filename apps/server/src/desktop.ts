/** Talking to the user's desktop. The EXE has no console window. */

const detached = (command: string[], env: Record<string, string> = {}): void => {
  Bun.spawn(command, {
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    windowsHide: true,
  }).unref();
};

export function openBrowser(url: string): void {
  if (process.platform === "win32") detached(["rundll32", "url.dll,FileProtocolHandler", url]);
  else detached([process.platform === "darwin" ? "open" : "xdg-open", url]);
}

/** A message box on Windows. The text is passed as data, never as part of the command. */
export function showMessage(text: string): void {
  if (process.platform !== "win32") return;
  detached(
    [
      "powershell.exe",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Add-Type -AssemblyName PresentationFramework; " +
        "[System.Windows.MessageBox]::Show($env:OTM_MESSAGE, 'Open Tally MCP') | Out-Null",
    ],
    { OTM_MESSAGE: text },
  );
}
