/** Running Windows' own tools. Full paths, so nothing else on the PATH can stand in for them. */
import { join } from "node:path";

const system32 = (): string => join(process.env.SystemRoot ?? "C:\\Windows", "System32");

async function run(
  command: string[],
  env: Record<string, string> = {},
): Promise<{ code: number; out: string }> {
  // PowerShell 7's module path, if inherited, stops Windows PowerShell loading its own modules.
  const inherited = Object.entries(process.env).filter(([k]) => k.toUpperCase() !== "PSMODULEPATH");
  const child = Bun.spawn(command, {
    cwd: system32(),
    env: { ...Object.fromEntries(inherited), ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
  });
  const timer = setTimeout(() => child.kill(), 120_000);
  const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  clearTimeout(timer);
  return { code, out };
}

/** The script must be fixed text. Paths and names go in as environment variables. */
export const powershell = (script: string, env: Record<string, string>) =>
  run(
    [
      join(system32(), "WindowsPowerShell", "v1.0", "powershell.exe"),
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference = 'Stop'; ${script}`,
    ],
    env,
  );

export const reg = (args: string[]) => run([join(system32(), "reg.exe"), ...args]);
