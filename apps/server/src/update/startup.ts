/** Starting when the user signs in to Windows: one value in the user's own "Run" list. */
import { BUILD } from "./build.ts";
import { reg } from "./windows.ts";

const RUN = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
/** Where Windows remembers that the user switched an entry off in Task Manager. */
const APPROVED =
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

export async function setStartAtLogin(on: boolean, exe: string): Promise<boolean> {
  const name = BUILD.startupName;
  if (!on) {
    await reg(["delete", RUN, "/v", name, "/f"]);
    return true;
  }
  const value = `"${exe}" --background`;
  const added = await reg(["add", RUN, "/v", name, "/t", "REG_SZ", "/d", value, "/f"]);
  return added.code === 0;
}

export async function forgetStartAtLogin(): Promise<void> {
  await reg(["delete", RUN, "/v", BUILD.startupName, "/f"]);
  await reg(["delete", APPROVED, "/v", BUILD.startupName, "/f"]);
}
