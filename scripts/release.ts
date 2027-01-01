/**
 * Makes a release on the signing PC: `bun run release`. See docs/releasing.md.
 *
 * Downloads the build GitHub Actions made of this commit, has Velopack sign everything while it
 * packs (so that patches are made from signed files), checks every signature and uploads a draft
 * release. A person publishes it.
 *
 * `--dry-run`            no signing, no upload
 * `--from <folder>`      use a local build instead of downloading (dry run only)
 * `--previous <folder>`  take the last release's packages from a folder (dry run only)
 * `--build normal`       release the normal build instead of the AOT one
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { z } from "zod";

import { EXE_NAME, PRODUCT_NAME, RELEASE_BUILD } from "../apps/server/src/update/build.ts";
import { inspect, refusal, signedBy, type PackageFile } from "../apps/server/src/update/verify.ts";
import { version } from "../package.json";
import server from "../apps/server/package.json";
import {
  ownFeed,
  packTitle,
  ReleaseConfigSchema,
  releaseNotes,
  signParams,
} from "./release-lib.ts";

const REPO = "madrecha/open-tally-mcp";
const WORKFLOW = "release.yml";
const PUBLISHER = "Madrecha Solutions Private Limited";

const root = join(import.meta.dir, "..");
const { values } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    from: { type: "string" },
    previous: { type: "string" },
    build: { type: "string", default: "aot" },
  },
});
const dryRun = values["dry-run"];
const work = join(root, ".local", "release", version);
const unsigned = values.from ? resolve(values.from) : join(work, "unsigned");
const packDir = join(work, "app");
const out = join(work, "releases");

function fail(message: string): never {
  console.error(`\nRelease stopped: ${message}`);
  process.exit(1);
}

/** Output is shown, and signtool can ask for the token's PIN. */
async function run(command: string[]): Promise<void> {
  const child = Bun.spawn(command, { cwd: root, stdio: ["inherit", "inherit", "inherit"] });
  if ((await child.exited) !== 0) fail(`this did not work: ${command.join(" ")}`);
}

function read(command: string[]): string {
  const done = Bun.spawnSync(command, { cwd: root, stderr: "inherit" });
  if (!done.success) fail(`this did not work: ${command.join(" ")}`);
  return done.stdout.toString().trim();
}

if (process.platform !== "win32") fail("releases are made on Windows.");
if (values.build !== "aot" && values.build !== "normal") fail("--build is aot or normal.");
if (!dryRun && (values.from || values.previous)) {
  fail("--from and --previous are for --dry-run only.");
}

const commit = values.from ? "" : read(["git", "rev-parse", "HEAD"]);
if (!dryRun) {
  if (read(["git", "status", "--porcelain"]) !== "") fail("there are uncommitted changes.");
  await run(["git", "fetch", "origin", "main"]);
  if (!Bun.spawnSync(["git", "merge-base", "--is-ancestor", commit, "origin/main"]).success) {
    fail("this commit is not on the main branch on GitHub.");
  }
}
const configFile = Bun.file(join(root, ".local", "release.json"));
let signing: string | null = null;
if (!dryRun) {
  if (!(await configFile.exists())) fail(".local/release.json is missing. See docs/releasing.md.");
  signing = signParams(ReleaseConfigSchema.parse(await configFile.json()));
}
const changelog = await Bun.file(join(root, "CHANGELOG.md")).text();
const notes = releaseNotes(changelog, version);
if (notes === null && !dryRun) fail(`CHANGELOG.md has no "## ${version}" section.`);

rmSync(packDir, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
if (!values.from) rmSync(unsigned, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });
mkdirSync(out, { recursive: true });

// 1. The build GitHub Actions made of exactly this commit.
if (!values.from) {
  const runs = z
    .array(z.object({ databaseId: z.number(), headSha: z.string() }))
    .parse(
      JSON.parse(
        read(
          `gh run list --repo ${REPO} --workflow ${WORKFLOW} --commit ${commit} --status success`
            .split(" ")
            .concat("--limit", "1", "--json", "databaseId,headSha"),
        ),
      ),
    );
  const found = runs[0];
  if (!found || found.headSha !== commit) {
    fail(`GitHub has no successful build of ${commit}. Run: gh workflow run ${WORKFLOW}`);
  }
  await run(
    `gh run download ${found.databaseId} --repo ${REPO} --name unsigned-release --dir`
      .split(" ")
      .concat(unsigned),
  );
}

const info = z
  .object({
    version: z.string(),
    appId: z.string(),
    commit: z.string(),
    flavor: z.enum(["release", "test"]),
    files: z.record(z.string(), z.string()),
  })
  .parse(await Bun.file(join(unsigned, "build-info.json")).json());
const name = values.build === "aot" ? "open-tally-mcp-aot.exe" : "open-tally-mcp.exe";
const source = join(unsigned, name);
if (info.version !== version) fail(`the build is version ${info.version}, not ${version}.`);
if (!dryRun && (info.flavor !== "release" || info.appId !== RELEASE_BUILD.appId)) {
  fail("this is a test build.");
}
if (!values.from && info.commit !== commit) fail("the build is of another commit.");
const hash = new Bun.CryptoHasher("sha256").update(await Bun.file(source).arrayBuffer());
if (hash.digest("hex") !== info.files[name]) fail(`${name} is not the file that was built.`);
if (!values.from) {
  // Proof from GitHub itself of which workflow and commit made this file.
  await run(
    `gh attestation verify`
      .split(" ")
      .concat(source, "--repo", REPO, "--source-digest", commit)
      .concat("--signer-workflow", `${REPO}/.github/workflows/${WORKFLOW}`),
  );
}
copyFileSync(source, join(packDir, EXE_NAME));

// 2. The last release's full package, to make the patch from.
if (values.previous) {
  for (const file of readdirSync(values.previous)) {
    if (file.endsWith("-full.nupkg") || file === "releases.win.json") {
      copyFileSync(join(values.previous, file), join(out, file));
    }
  }
} else if (!values.from) {
  const releases = z
    .array(z.object({ tagName: z.string() }))
    .parse(
      JSON.parse(
        read(
          `gh release list --repo ${REPO} --exclude-drafts --exclude-pre-releases --limit 1`
            .split(" ")
            .concat("--json", "tagName"),
        ),
      ),
    );
  const last = releases[0]?.tagName;
  if (last === undefined) console.log("No earlier release: there will be no patch.");
  else {
    if (Bun.semver.order(version, last.replace(/^v/, "")) <= 0) {
      fail(`version ${version} is not newer than ${last}. Raise it in package.json.`);
    }
    await run(
      `gh release download ${last} --repo ${REPO} --pattern *-full.nupkg --dir`
        .split(" ")
        .concat(out),
    );
  }
}

// 3. Velopack's packer, the same version as the library inside the program.
const vpkVersion = server.dependencies.velopack;
const tools = join(root, ".local", "vpk", vpkVersion);
const vpk = process.env.OTM_VPK ?? join(tools, "vpk.exe");
if (!existsSync(vpk)) {
  await run(["dotnet", "tool", "install", "vpk", "--version", vpkVersion, "--tool-path", tools]);
}
const notesFile = join(work, "notes.md");
await Bun.write(notesFile, `${notes ?? "Test release."}\n`);

if (signing !== null) {
  console.log(
    "\nSigning. Enter the token's PIN when its window asks; it may ask more than once.\n",
  );
}
await run([
  vpk,
  "pack",
  "--packId",
  info.appId,
  "--packVersion",
  version,
  "--packDir",
  packDir,
  "--mainExe",
  EXE_NAME,
  "--packTitle",
  packTitle(info.appId),
  "--packAuthors",
  PUBLISHER,
  // The installer, the updater and the entry under Installed apps.
  "--icon",
  join(root, "assets/logo/app.ico"),
  "--runtime",
  "win-x64",
  "--outputDir",
  out,
  "--releaseNotes",
  notesFile,
  "--shortcuts",
  "StartMenuRoot",
  "--noPortable",
  "--noStub",
  "--delta",
  "BestSize",
  ...(signing === null ? [] : ["--signParams", signing]),
]);

// 4. Every signature, checked the way an installed copy will check it.
const full = join(out, `${info.appId}-${version}-full.nupkg`);
const setup = join(out, `${info.appId}-win-Setup.exe`);
async function checked(file: string): Promise<PackageFile[]> {
  const scratch = join(work, "check");
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  const files = await inspect(file, scratch);
  rmSync(scratch, { recursive: true, force: true });
  return files;
}
const packaged = await checked(full);
const signer = dryRun ? "" : RELEASE_BUILD.signer;
const wrong = refusal(packaged, version, signer);
if (wrong !== null) fail(`installed copies would refuse the package. ${wrong}`);
const installer = await checked(setup);
if (!dryRun) {
  for (const file of [...packaged, ...installer].filter((f) => f.program)) {
    if (!signedBy(file, signer)) fail(`${file.path} is not signed by ${signer}.`);
    if (!file.timestamped) fail(`${file.path} has no timestamp.`);
  }
}

// 5. Only this release's files are uploaded.
const installerName = join(out, "OpenTallyMCP-Setup.exe");
copyFileSync(setup, installerName);
const feedFile = join(out, "releases.win.json");
const feed = ownFeed(await Bun.file(feedFile).json(), version);
await Bun.write(feedFile, JSON.stringify(feed));
const assets = [installerName, feedFile, ...feed.Assets.map((a) => join(out, a.FileName))];

console.log("\nFiles of this release:");
for (const file of assets) console.log(`  ${file} (${Bun.file(file).size} bytes)`);

if (dryRun) {
  console.log("\nDry run: nothing was signed or uploaded.");
} else {
  await run([
    "gh",
    "release",
    "create",
    `v${version}`,
    "--repo",
    REPO,
    "--draft",
    "--target",
    commit,
    "--title",
    `Open Tally MCP ${version}`,
    "--notes-file",
    notesFile,
    ...assets,
  ]);
  console.log("\nA draft release was made. Check it on GitHub, then press Publish.");
}
