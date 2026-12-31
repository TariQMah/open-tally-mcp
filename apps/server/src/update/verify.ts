/**
 * Velopack checks downloads against the hashes in the release feed, not who made them: anyone able
 * to change the feed could offer any program. So an update is installed only if every program file
 * in it carries a valid signature of our company, and its own version is the one offered.
 *
 * The company is matched by the organisation name in the certificate, not by the certificate, so a
 * renewed certificate is accepted. Timestamped signatures stay valid after a certificate expires.
 */
import { z } from "zod";

import { EXE_NAME, PRODUCT_NAME } from "./build.ts";
import { powershell } from "./windows.ts";

const FileSchema = z.object({
  /** The path inside the package, with `/`. */
  path: z.string(),
  program: z.boolean(),
  status: z.string(),
  /** The certificate subject, one part per line. */
  subject: z.string(),
  product: z.string(),
  version: z.string(),
  /** Needed for the signature to outlive the certificate. Checked when releasing. */
  timestamped: z.boolean(),
});
export type PackageFile = z.infer<typeof FileSchema>;

/**
 * Unpacks a package (or takes one EXE) and reports each file's signature and version. A file counts
 * as a program by its first bytes, whatever its name is.
 */
const INSPECT = `
$target = $env:OTM_PACKAGE
$items = New-Object System.Collections.ArrayList
if ($target.EndsWith('.exe')) {
  [void]$items.Add(@((Split-Path -Leaf $target), $target))
} else {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($target)
  try {
    $n = 0
    foreach ($entry in $zip.Entries) {
      $n++
      $ext = [IO.Path]::GetExtension($entry.FullName)
      if ($ext -notmatch '^\\.[A-Za-z0-9]{1,12}$') { $ext = '.bin' }
      $out = Join-Path $env:OTM_WORK ("$n" + $ext)
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $out, $true)
      [void]$items.Add(@($entry.FullName, $out))
    }
  } finally { $zip.Dispose() }
}
$result = foreach ($item in $items) {
  $file = $item[1]
  $stream = [IO.File]::OpenRead($file)
  $first = $stream.ReadByte(); $second = $stream.ReadByte()
  $stream.Dispose()
  $program = ($first -eq 77 -and $second -eq 90)
  $status = ''; $subject = ''; $product = ''; $version = ''; $timestamped = $false
  if ($program) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    $status = [string]$signature.Status
    if ($signature.SignerCertificate) {
      $flags = [Security.Cryptography.X509Certificates.X500DistinguishedNameFlags]::UseNewLines
      $subject = $signature.SignerCertificate.SubjectName.Decode($flags)
    }
    $timestamped = [bool]$signature.TimeStamperCertificate
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($file)
    $product = ([string]$info.ProductName).Trim()
    $version = ([string]$info.FileVersion).Trim()
  }
  [pscustomobject]@{ path = $item[0].Replace('\\', '/'); program = $program; status = $status
    subject = $subject; product = $product; version = $version; timestamped = $timestamped }
}
[Console]::OutputEncoding = [Text.Encoding]::UTF8
ConvertTo-Json -Compress -InputObject @($result)
`;

/** `work` is an empty folder to unpack into. */
export async function inspect(target: string, work: string): Promise<PackageFile[]> {
  const { code, out } = await powershell(INSPECT, { OTM_PACKAGE: target, OTM_WORK: work });
  if (code !== 0) throw new Error("The downloaded update could not be opened and checked.");
  return z.array(FileSchema).parse(JSON.parse(out));
}

/** The `O=` part of a subject. */
export function organisation(subject: string): string {
  const line = subject.split(/\r?\n/).find((l) => l.startsWith("O="));
  return line === undefined ? "" : line.slice(2).replace(/^"(.*)"$/, "$1");
}

export const signedBy = (file: PackageFile, signer: string): boolean =>
  file.status === "Valid" && organisation(file.subject) === signer;

/** Everything Velopack puts in a Windows package of a single-EXE program. */
const APP_FILES = new Set([EXE_NAME, "Squirrel.exe", "sq.version"]);
const METADATA = /^([^/]+\.nuspec|\[Content_Types\]\.xml|_rels\/\.rels|package\/services\/.+)$/;

const core = (version: string): string => version.split(/[-+]/)[0] ?? "";

/** `null` when the package may be installed, else what is wrong with it. */
export function refusal(
  files: readonly PackageFile[],
  version: string,
  signer: string,
): string | null {
  for (const file of files) {
    const app = /^lib\/[^/]+\/([^/]+)$/.exec(file.path)?.[1];
    // Nothing unexpected may sit beside the EXE: a DLL there would be loaded into it.
    if (app === undefined ? !METADATA.test(file.path) : !APP_FILES.has(app)) {
      return `It holds an unexpected file (${file.path}).`;
    }
    if (app === undefined && file.program) return `It holds an unexpected program (${file.path}).`;
    if (file.program && signer !== "" && !signedBy(file, signer)) {
      return `It is not signed by ${signer}.`;
    }
  }
  const main = files.find((f) => f.path.endsWith(`/${EXE_NAME}`));
  if (!main?.program) return "The program is missing from it.";
  // The signed version resource, so an old release cannot be offered under a new number.
  if (main.product !== PRODUCT_NAME) return "It is a different program.";
  if (main.version !== `${core(version)}.0`) return "Its version is not the one that was offered.";
  return null;
}
