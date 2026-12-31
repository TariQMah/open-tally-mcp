# Releasing

**Not finished: do not release yet.**

Done (code committed, checks and unit tests passed): release command (`bun run release`, `scripts/release.ts`),
`release.yml`, update check/download/signer check (`apps/server/src/update`), `/api/update`, Velopack hooks,
start at sign-in, bridge copy in `%LOCALAPPDATA%\OpenTallyMCP\bin`. App id `Madrecha.OpenTallyMCP`; uninstall
keeps the data folder `%LOCALAPPDATA%\OpenTallyMCP`.

Proven on Windows (unsigned, test id): AOT build; `release --dry-run` packed 0.0.1 (package 50 MB, installer 59 MB).

Not done: any install, update or uninstall test; loading Velopack's library in the built EXE; patches and other
measurements; the normal build; signing; a GitHub release; the process-tree test (`taskkill /T`), also during an
update; the go-between not blocking the bridge copy's replacement; this guide for the signing PC.

The web page does not yet show updates or send `POST /api/update/editing`.

For install tests build with `OTM_BUILD` (see `update/build.ts`) and set a dead Tally port in the test data
folder first. No test install, uncommitted work of this task or temporary Windows folder is left.
