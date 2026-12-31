/** Which settings changes need a warning or the PIN. Mirrors the rule the app itself applies. */
import { resolveMode, type Settings, type SettingsUpdate } from "@otm/shared";

export interface Risk {
  /** Direct Write is newly turned on for everything that follows the general mode. */
  direct: boolean;
  /** Companies that newly get Direct Write. */
  companies: string[];
  address: boolean;
}

export function riskOf(before: Settings, patch: SettingsUpdate): Risk {
  const after: Settings = { ...before, ...patch };
  const names = new Set([...Object.keys(before.companyModes), ...Object.keys(after.companyModes)]);
  return {
    direct: after.mode === "direct" && before.mode !== "direct",
    companies: [...names].filter(
      (name) => resolveMode(after, name) === "direct" && resolveMode(before, name) !== "direct",
    ),
    address: after.tally.host !== before.tally.host || after.tally.port !== before.tally.port,
  };
}
