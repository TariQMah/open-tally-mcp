import { expect, test } from "bun:test";

import {
  ownFeed,
  packTitle,
  ReleaseConfigSchema,
  releaseNotes,
  signParams,
} from "./release-lib.ts";

test("the certificate is chosen by thumbprint, else by subject", () => {
  const thumbprint = "aa bb cc dd ee ff 00 11 22 33 44 55 66 77 88 99 aa bb cc dd";
  const config = ReleaseConfigSchema.parse({ certificateThumbprint: thumbprint });
  expect(signParams(config)).toStartWith("/sha1 aabbccddeeff00112233445566778899aabbccdd /fd");
  expect(signParams(config)).toContain("/tr http://timestamp.globalsign.com/");
  expect(signParams(ReleaseConfigSchema.parse({ certificateSubject: "A Ltd" }))).toStartWith(
    '/n "A Ltd" /fd sha256',
  );
  expect(ReleaseConfigSchema.safeParse({}).success).toBe(false);
  expect(ReleaseConfigSchema.safeParse({ certificateSubject: 'x" & calc' }).success).toBe(false);
});

test("the feed keeps only the packages of this release", () => {
  const asset = (Version: string, Type: string) => ({ Version, Type, FileName: `${Version}` });
  const feed = {
    Assets: [asset("1.0.0", "Full"), asset("1.1.0", "Full"), asset("1.1.0", "Delta")],
  };
  expect(ownFeed(feed, "1.1.0").Assets.map((a) => a.Type)).toEqual(["Full", "Delta"]);
});

test("release notes come from the changelog", () => {
  const log = "# Changelog\n\n## [1.1.0] - 2027-02-01\n\n- New.\n\n## 1.0.0\n\n- First.\n";
  expect(releaseNotes(log, "1.1.0")).toBe("- New.");
  expect(releaseNotes(log, "1.0.0")).toBe("- First.");
  expect(releaseNotes(log, "1.0")).toBeNull();
});

test("a test build does not take the real installation's title", () => {
  expect(packTitle("Madrecha.OpenTallyMCP")).toBe("Open Tally MCP");
  expect(packTitle("OTM-Trial-2")).toBe("OTM-Trial-2");
});
