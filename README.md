# Open Tally MCP

Open Tally MCP is being built to let AI apps read TallyPrime, and prepare entries for you to check
before they go into Tally.

**This is an early development version. There is nothing to download or install yet.**

## What is planned

- An easy setup on the Windows computer where TallyPrime runs.
- Nothing changes in Tally without being checked and logged.
- Your approval before an entry is posted, unless you choose otherwise.

The full plan is in [docs/DESIGN.md](docs/DESIGN.md).

## Not affiliated with Tally

This project is not affiliated with Tally Solutions and is not endorsed by them. "Tally" and
"TallyPrime" belong to their owner.

## For developers

You need [Bun](https://bun.com) 1.5. Read [AGENTS.md](AGENTS.md) first.

```sh
bun install
bun run dev        # server and web page
bun fmt
bun lint
bun check
bun test
bun run build:exe  # on Windows only
```

## Licence

Copyright (C) Madrecha Solutions Private Limited.

Licensed under the [GNU Affero General Public License, version 3](LICENSE).
