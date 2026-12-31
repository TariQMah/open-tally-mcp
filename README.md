# Open Tally MCP

Open Tally MCP is being built to let AI apps read TallyPrime, and prepare entries for you to check
before they go into Tally.

**Early development. Nothing has been released, so there is nothing to download or install yet.
The program cannot read or change anything in Tally through an AI app today.**

## For accountants

### What it is meant to do

Everything in this part is the plan, not something that works now.

- Run on the Windows computer where TallyPrime is, with a web page for setup, approvals and the log.
- Let you ask an AI app for reports, ledger statements, outstanding amounts and entries.
- Let the AI app prepare new entries, changes and deletions, which are checked before anything happens.
- Keep a log of every entry added, changed or deleted.
- Keep short notes about how each company does its books, such as "Petrol goes to Vehicle Expenses".
  A note suggested by an AI is not used until you accept it.

The first test version is planned to cover reports, journal, payment, receipt and contra vouchers, and
ledgers. GST sales and purchases and stock items are planned for the version after that.

### The three modes (planned)

| Mode                                     | What happens when the AI wants to create, change or delete something  |
| ---------------------------------------- | --------------------------------------------------------------------- |
| Read Only                                | It is refused.                                                        |
| Write after Approval (the usual setting) | It is saved as a draft. Nothing goes into Tally until you approve it. |
| Direct Write                             | It is posted at once, after the same checks.                          |

### AI apps (planned)

The first apps planned are Claude Desktop, Claude Code, OpenCode and Pi. Others are to follow.
None of them can be connected yet.

### Privacy (planned design)

- The program is to accept connections from your own computer only.
- No usage tracking. The program itself is to contact only Tally and GitHub (for updates).
- An option to hide PAN, GSTIN, bank, phone and address details from the AI. It will be off unless
  you turn it on.

Your AI app is a separate program. If it uses a model on the internet, whatever it reads from Tally
is sent to that provider. Check their terms before using it with client data.

There are limits to what the program can protect against. See [SECURITY.md](SECURITY.md).

### Where things stand

The design is agreed and the groundwork is being built. There is no release date.
Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Help

[SUPPORT.md](SUPPORT.md) says where to ask. Never post real company data there.

## Not affiliated with Tally

This project is not affiliated with Tally Solutions and is not endorsed by them. "Tally" and
"TallyPrime" belong to their owner.

## For developers

The stack is Bun, TypeScript, Hono, SQLite with Drizzle, and Vue with Quasar. Some of this is still
to be added. The full plan is in [docs/DESIGN.md](docs/DESIGN.md) and current progress in
[docs/PROGRESS.md](docs/PROGRESS.md).

You need [Bun](https://bun.com) 1.5.

```sh
bun install
bun run dev        # server and web page
bun fmt
bun lint
bun check
bun test
bun run build:exe  # on Windows only
```

- [CONTRIBUTING.md](CONTRIBUTING.md): how to suggest a change (please open an issue, not a pull request) and
  how to set up the code.
- [AGENTS.md](AGENTS.md): code rules, for people and AI agents.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): how we treat each other.
- [SECURITY.md](SECURITY.md): how to report a security problem.

## Credits

[tally-mcp-server](https://github.com/dhananjay1405/tally-mcp-server) by Dhananjay Gokhale (MIT) was
studied for the design. Any code or templates reused will keep its copyright notice.

## Licence

Copyright (C) Madrecha Solutions Private Limited.

Licensed under the [GNU Affero General Public License, version 3](LICENSE).
