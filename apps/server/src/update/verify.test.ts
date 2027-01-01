import { expect, test } from "bun:test";

import { fileVersion } from "./build.ts";
import { organisation, refusal, type PackageFile } from "./verify.ts";

const SIGNER = "Madrecha Solutions Private Limited";

const program = (path: string, over: Partial<PackageFile> = {}): PackageFile => ({
  path,
  program: true,
  status: "Valid",
  subject: `CN=${SIGNER}\r\nO=${SIGNER}\r\nC=IN`,
  product: "Open Tally MCP",
  version: "1.2.0.0",
  timestamped: true,
  ...over,
});
const plain = (path: string): PackageFile =>
  program(path, { program: false, status: "", subject: "", product: "", version: "" });

const good = (over: Partial<PackageFile> = {}): PackageFile[] => [
  plain("App.nuspec"),
  plain("[Content_Types].xml"),
  plain("_rels/.rels"),
  plain("lib/app/sq.version"),
  program("lib/app/open-tally-mcp.exe", over),
  program("lib/app/Squirrel.exe", { product: "Velopack", version: "1.3.39.0" }),
];

test("a signed release of the offered version is accepted", () => {
  expect(refusal(good(), "1.2.0", SIGNER)).toBeNull();
  const beta = good({ version: fileVersion("1.2.0-beta.1") });
  expect(refusal(beta, "1.2.0-beta.1", SIGNER)).toBeNull();
});

test("a beta cannot be offered as the final release, or as another beta", () => {
  const beta = good({ version: fileVersion("1.2.0-beta.1") });
  expect(refusal(beta, "1.2.0", SIGNER)).toContain("version");
  expect(refusal(beta, "1.2.0-beta.2", SIGNER)).toContain("version");
  expect(refusal(good(), "1.2.0-beta.1", SIGNER)).toContain("version");
  expect(fileVersion("1.2.0+build.5")).toBe("1.2.0.0");
});

test("unsigned, altered or someone else's programs are refused", () => {
  for (const over of [
    { status: "NotSigned", subject: "" },
    { status: "HashMismatch" },
    { status: "UnknownError" },
    { subject: "CN=Another Ltd\nO=Another Ltd" },
    // The name in another part of the subject is not the organisation.
    { subject: `CN=${SIGNER}\nOU=O=${SIGNER}` },
  ]) {
    expect(refusal(good(over), "1.2.0", SIGNER)).toContain("not signed");
  }
  const updater = good();
  updater[5] = program("lib/app/Squirrel.exe", { status: "NotSigned" });
  expect(refusal(updater, "1.2.0", SIGNER)).toContain("not signed");
});

test("an old release under a new number, or another product of ours, is refused", () => {
  expect(refusal(good(), "9.0.0", SIGNER)).toContain("version");
  expect(refusal(good({ product: "Something else" }), "1.2.0", SIGNER)).toContain("different");
});

test("nothing may be added to the package", () => {
  for (const extra of [
    "lib/app/version.dll",
    "lib/app/sub/x.exe",
    "other.exe",
    "lib/app/notes.txt",
  ]) {
    expect(refusal([...good(), program(extra)], "1.2.0", SIGNER)).toContain("unexpected");
  }
  expect(refusal([...good(), program("package/services/x")], "1.2.0", SIGNER)).toContain(
    "unexpected",
  );
  expect(refusal([], "1.2.0", SIGNER)).toContain("missing");
  const swapped = good();
  swapped[5] = program("lib/app/Squirrel.exe", { product: "Open Tally MCP" });
  expect(refusal(swapped, "1.2.0", SIGNER)).toContain("updater");
});

test("only lib/app is accepted, so that a newer EXE cannot be hidden beside an old one", () => {
  const old = program("lib/a/open-tally-mcp.exe", { version: "1.2.0.0" });
  const other = [...good({ version: "1.0.0.0" })];
  expect(refusal([old, ...other], "1.2.0", SIGNER)).toContain("unexpected");
  expect(refusal([...good(), program("Lib/app/open-tally-mcp.exe")], "1.2.0", SIGNER)).toContain(
    "twice",
  );
  expect(refusal([...good(), program("lib/App/Squirrel.exe")], "1.2.0", SIGNER)).toContain("twice");
});

test("no path may be in the package twice, whatever its case", () => {
  for (const path of [
    "lib/app/open-tally-mcp.exe",
    "lib/app/OPEN-TALLY-MCP.exe",
    "lib/app/sq.version",
    "app.nuspec",
  ]) {
    const extra = path.endsWith(".exe") ? program(path, { version: "1.0.0.0" }) : plain(path);
    expect(refusal([...good(), extra], "1.2.0", SIGNER)).toContain("twice");
  }
});

test("organisation names with commas are quoted", () => {
  expect(organisation('CN=x\r\nO="Acme, Inc."\r\nC=US')).toBe("Acme, Inc.");
});

test("the installer's picture is allowed in a package, but not a program under its name", () => {
  expect(refusal([...good(), plain("setup.ico")], "1.2.0", SIGNER)).toBeNull();
  expect(refusal([...good(), program("setup.ico")], "1.2.0", SIGNER)).toContain("unexpected");
});
