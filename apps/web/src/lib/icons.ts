/**
 * The few icons Quasar draws itself, as Lucide paths, so that no icon font is loaded. The paths
 * are copied from Lucide (ISC licence): chevron-down, x, circle-alert and the chevrons.
 */
import type { QuasarIconSet } from "quasar";
import names from "quasar/icon-set/material-icons.js";

const line =
  "@@fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round";
const svg = (...paths: string[]) => `${paths.map((d) => `${d}${line}`).join("&&")}|0 0 24 24`;

const down = svg("M6 9l6 6 6-6");
const cross = svg("M18 6 6 18", "M6 6l12 12");
const left = svg("M15 18l-6-6 6-6");
const right = svg("M9 18l6-6-6-6");
const alert = svg("M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0", "M12 8v4", "M12 16h.01");

/** Every other name is blanked: a Material name would show as a word without the font. */
const blank = Object.fromEntries(
  Object.entries(names).map(([group, value]) => [
    group,
    typeof value === "string"
      ? value
      : Object.fromEntries(Object.keys(value as object).map((key) => [key, ""])),
  ]),
) as unknown as QuasarIconSet;

export const iconSet: QuasarIconSet = {
  ...blank,
  name: "lucide",
  arrow: { ...blank.arrow, dropdown: down },
  field: { clear: cross, error: alert },
  tabs: { ...blank.tabs, left, right },
};
