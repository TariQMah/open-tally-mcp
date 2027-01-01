/**
 * Values fixed when the EXE is built (`bun build --define`, see scripts/build-exe.ts). Install tests
 * build with another id, folder and port, so that they never touch a real installation. There is no
 * way to change these while the program runs.
 */
export interface BuildInfo {
  /** Velopack's id and the name of the install folder. Must differ from `dataFolder` in any case. */
  appId: string;
  /** Folder under %LOCALAPPDATA% for the database and settings. Updates never touch it. */
  dataFolder: string;
  /** Name of the start-at-login entry. */
  startupName: string;
  port: number;
  /** A GitHub repository address, or (install tests only) a folder or a web server. */
  updateSource: string;
  /** Only updates signed by this organisation are installed. Empty only in install tests. */
  signer: string;
  /** Install tests: never open a browser or a message box. */
  quiet: boolean;
}

export const REPOSITORY = "https://github.com/madrecha/open-tally-mcp";

export const RELEASE_BUILD: BuildInfo = {
  appId: "Madrecha.OpenTallyMCP",
  dataFolder: "OpenTallyMCP",
  startupName: "OpenTallyMCP",
  port: 47800,
  updateSource: REPOSITORY,
  signer: "Madrecha Solutions Private Limited",
  quiet: false,
};

export const PRODUCT_NAME = "Open Tally MCP";
export const EXE_NAME = "open-tally-mcp.exe";

/**
 * The four numbers in the EXE's version resource, which Windows allows to hold numbers only. A
 * final version ends in 0 and a pre-release in a number made from its label, so that a beta cannot
 * be offered as the final release of the same number. Build metadata (`+…`) does not count.
 */
export function fileVersion(version: string): string {
  const [, core = "", label] = /^([^-+]+)(?:-([^+]+))?/.exec(version) ?? [];
  if (label === undefined) return `${core}.0`;
  let hash = 0;
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) % 65_535;
  return `${core}.${hash + 1}`;
}

declare const OTM_BUILD: Partial<BuildInfo> | undefined;

export const BUILD: BuildInfo = {
  ...RELEASE_BUILD,
  ...(typeof OTM_BUILD === "object" ? OTM_BUILD : {}),
};
