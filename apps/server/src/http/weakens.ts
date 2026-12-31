/** With a PIN set, loosening protection or removing evidence needs it; tightening never does. */
import { resolveMode, type Mode, type Settings } from "@otm/shared";

const FREEDOM: Record<Mode, number> = { read_only: 0, approval: 1, direct: 2 };

/** `true` when some company, listed or not, may now do more than before. */
function allowsMore(before: Settings, after: Settings): boolean {
  if (FREEDOM[after.mode] > FREEDOM[before.mode]) return true;
  const companies = [...Object.keys(before.companyModes), ...Object.keys(after.companyModes)];
  return companies.some((c) => FREEDOM[resolveMode(after, c)] > FREEDOM[resolveMode(before, c)]);
}

const days = (retention: Settings["logRetentionDays"]): number => retention ?? Infinity;

export function needsPin(before: Settings, after: Settings): boolean {
  return (
    allowsMore(before, after) ||
    days(after.logRetentionDays) < days(before.logRetentionDays) ||
    (before.hideSensitive && !after.hideSensitive) ||
    (before.editScope === "own" && after.editScope === "any") ||
    after.tally.host !== before.tally.host ||
    after.tally.port !== before.tally.port
  );
}
