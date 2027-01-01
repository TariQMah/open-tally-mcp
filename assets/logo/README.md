# Logo

A ledger T-account: debit on one side, credit on the other.

| File                                         | Use                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| `logo.svg`                                   | 32 px and larger                                                            |
| `logo-small.svg`                             | 16 to 24 px, drawn on whole pixels. Copied to `apps/web/public/favicon.svg` |
| `logo-waiting.svg`, `logo-waiting-small.svg` | The same with a red dot: entries wait                                       |
| `app.ico`                                    | The program and installer                                                   |
| `tray.ico`, `tray-waiting.ico`               | The icon near the clock                                                     |

After changing an SVG, run `bun assets/logo/make-ico.ts` (needs Google Chrome; set `CHROME` to use
another name or path), copy `logo-small.svg` over the favicon, and commit the results. Builds use the
committed `.ico` files and do not need Chrome.
