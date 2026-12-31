/** Which settings changes need a warning or the PIN. Mirrors the rule the app itself applies. */
import { type Mode, resolveMode, type Settings, type SettingsUpdate } from "@otm/shared";

export interface Risk {
  /** Direct Write is newly turned on for everything that follows the general mode. */
  direct: boolean;
  /** Companies that newly get Direct Write. */
  companies: string[];
  address: boolean;
  /** Protection is loosened or evidence removed, so a PIN is needed when one is set. */
  weakens: boolean;
}

const FREEDOM: Record<Mode, number> = { read_only: 0, approval: 1, direct: 2 };
const days = (retention: Settings["logRetentionDays"]): number => retention ?? Infinity;

export function riskOf(before: Settings, patch: SettingsUpdate): Risk {
  const after: Settings = { ...before, ...patch };
  const names = [
    ...new Set([...Object.keys(before.companyModes), ...Object.keys(after.companyModes)]),
  ];
  const address = after.tally.host !== before.tally.host || after.tally.port !== before.tally.port;
  const allowsMore =
    FREEDOM[after.mode] > FREEDOM[before.mode] ||
    names.some((c) => FREEDOM[resolveMode(after, c)] > FREEDOM[resolveMode(before, c)]);
  return {
    direct: after.mode === "direct" && before.mode !== "direct",
    companies: names.filter(
      (name) => resolveMode(after, name) === "direct" && resolveMode(before, name) !== "direct",
    ),
    address,
    weakens:
      allowsMore ||
      address ||
      days(after.logRetentionDays) < days(before.logRetentionDays) ||
      (before.hideSensitive && !after.hideSensitive) ||
      (before.editScope === "own" && after.editScope === "any"),
  };
}
