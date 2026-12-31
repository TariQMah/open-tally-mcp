/** The parts of the release command that decide things, apart so that they can be tested. */
import { z } from "zod";

/** `.local/release.json` on the signing PC. It is never committed. */
export const ReleaseConfigSchema = z
  .strictObject({
    /** The certificate on the token, by thumbprint (best) or by the name it was issued to. */
    certificateThumbprint: z
      .string()
      .transform((value) => value.replace(/\s/g, ""))
      .pipe(z.string().regex(/^[0-9A-Fa-f]{40}$/, "A thumbprint is 40 hex characters."))
      .optional(),
    certificateSubject: z
      .string()
      .regex(/^[^"%]+$/)
      .optional(),
    timestampUrl: z
      .string()
      .regex(/^https?:\/\/[\w.\-/:]+$/)
      .default("http://timestamp.globalsign.com/tsa/r6advanced1"),
  })
  .refine((c) => c.certificateThumbprint ?? c.certificateSubject, {
    message: "Give certificateThumbprint or certificateSubject.",
  });
export type ReleaseConfig = z.infer<typeof ReleaseConfigSchema>;

/** What `signtool sign` is given, apart from the files. */
export function signParams(config: ReleaseConfig): string {
  const certificate = config.certificateThumbprint
    ? `/sha1 ${config.certificateThumbprint}`
    : `/n "${config.certificateSubject}"`;
  return `${certificate} /fd sha256 /tr ${config.timestampUrl} /td sha256 /d "Open Tally MCP"`;
}

const FeedSchema = z.looseObject({
  Assets: z.array(z.looseObject({ Version: z.string(), FileName: z.string(), Type: z.string() })),
});
export type Feed = z.infer<typeof FeedSchema>;

/**
 * Keeps only this release's packages in the feed. The updater joins the feeds of the latest
 * releases, and a package listed twice would have its patch applied twice.
 */
export function ownFeed(feed: unknown, version: string): Feed {
  const parsed = FeedSchema.parse(feed);
  return { ...parsed, Assets: parsed.Assets.filter((asset) => asset.Version === version) };
}

/** The section of CHANGELOG.md headed `## <version>` or `## [<version>]`. */
export function releaseNotes(changelog: string, version: string): string | null {
  const lines = changelog.split(/\r?\n/);
  const escaped = version.replace(/[.+]/g, "\\$&");
  const heading = new RegExp(`^## \\[?v?${escaped}\\]?(\\s|$)`);
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  const notes = rest
    .slice(0, end === -1 ? undefined : end)
    .join("\n")
    .trim();
  return notes === "" ? null : notes;
}
