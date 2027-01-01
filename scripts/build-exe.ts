/**
 * Builds the Windows program twice: `dist/open-tally-mcp.exe` (normal) and
 * `dist/open-tally-mcp-aot.exe` (ahead-of-time compiled). Both embed the web page.
 * Run on Windows with `bun run build:exe`; AOT cannot cross-compile. `--only aot` or `--only normal`
 * builds one. `dist/build-info.json` records what was built, for the release command.
 *
 * `OTM_BUILD` (JSON, see apps/server/src/update/build.ts) makes a test build with another app id,
 * folder and port, for trying the installer without touching a real installation.
 */
import { statSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { fileVersion, RELEASE_BUILD } from "../apps/server/src/update/build.ts";
import { version } from "../package.json";

if (process.platform !== "win32") {
  console.error("The EXE can only be built on Windows.");
  process.exit(1);
}

const root = join(import.meta.dir, "..");
const { values } = parseArgs({ options: { only: { type: "string" } } });
const flavor = process.env.OTM_BUILD;

async function run(args: string[], cwd: string): Promise<void> {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) {
    console.error(`Build step failed: bun ${args.join(" ")}`);
    process.exit(1);
  }
}

await run(["run", "build"], join(root, "apps/web"));

const common = [
  "build",
  "--compile",
  "--minify",
  "apps/server/src/main.ts",
  "--asset",
  "apps/web/dist",
  // A .env or bunfig.toml in the folder the program is started from must not change it.
  "--no-compile-autoload-dotenv",
  "--no-compile-autoload-bunfig",
  "--windows-hide-console",
  `--windows-icon=${join(root, "assets/logo/app.ico")}`,
  "--windows-title=Open Tally MCP",
  "--windows-publisher=Madrecha Solutions Private Limited",
  // The updater compares this with the version on offer.
  `--windows-version=${fileVersion(version)}`,
  "--windows-description=Open Tally MCP",
  "--windows-copyright=Copyright Madrecha Solutions Private Limited. AGPL-3.0.",
  ...(flavor ? [`--define=OTM_BUILD=${JSON.stringify(JSON.parse(flavor))}`] : []),
];

const builds = [
  { kind: "normal", name: "open-tally-mcp.exe", flags: ["--bytecode", "--format=esm"] },
  { kind: "aot", name: "open-tally-mcp-aot.exe", flags: ["--aot"] },
].filter((build) => !values.only || build.kind === values.only);

const files: Record<string, string> = {};
for (const { name, flags } of builds) {
  const outfile = join(root, "dist", name);
  await run([...common, ...flags, `--outfile=${outfile}`], root);
  console.log(`Built dist/${name} (${Math.round(statSync(outfile).size / 1_000_000)} MB)`);
  const hash = new Bun.CryptoHasher("sha256").update(await Bun.file(outfile).arrayBuffer());
  files[name] = hash.digest("hex");
}

const git = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: root });
await Bun.write(
  join(root, "dist", "build-info.json"),
  `${JSON.stringify(
    {
      version,
      appId: { ...RELEASE_BUILD, ...(flavor ? JSON.parse(flavor) : {}) }.appId,
      commit: git.success ? git.stdout.toString().trim() : "",
      flavor: flavor ? "test" : "release",
      bun: Bun.version,
      files,
    },
    null,
    2,
  )}\n`,
);
