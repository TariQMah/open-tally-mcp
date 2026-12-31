import { expect, test } from "bun:test";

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
  expect(refusal(good(), "1.2.0-beta.1", SIGNER)).toBeNull();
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
});

test("organisation names with commas are quoted", () => {
  expect(organisation('CN=x\r\nO="Acme, Inc."\r\nC=US')).toBe("Acme, Inc.");
});
