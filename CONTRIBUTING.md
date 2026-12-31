# Contributing

The project is in early development. Please open an issue before starting a large change.

## Set up

You need [Bun](https://bun.com) 1.5.

```sh
bun install
bun run dev
```

`bun run dev` starts the server on `http://127.0.0.1:47800` and the web page on the address Vite
prints. `bun run build:exe` builds the Windows programs and works on Windows only.

Read [docs/DESIGN.md](docs/DESIGN.md) first. It is approved; if you think part of it is wrong, say so
in an issue instead of changing direction in code.

## Checks

All four must pass before you commit:

```sh
bun fmt
bun lint
bun check
bun test
```

Do not weaken or skip a test to make it pass.

## Code rules

Follow [AGENTS.md](AGENTS.md). It covers the folder layout, money handling, XML escaping, the
database and dependencies.

## Testing without Tally

You do not need TallyPrime to run the tests, and new tests must not need it. For anything that talks
to Tally, use a fake Tally server (it belongs in `packages/tally`) and made-up data.

If you try something against a real TallyPrime, use a disposable dummy company, never books you rely
on.

## Real business data

Never put real business data in issues, pull requests, commits, tests or fixtures. This includes
company and party names, amounts, GSTIN, PAN, bank details, raw Tally responses, logs and
screenshots. Make up sample data.

## Commits and pull requests

Keep each commit to one finished piece of work. Start the message with a type, as in the history:

```
feat: minimal server and web page, Vue linting, README
feat(shared): draft revision for approvals and web sign-in contract
docs: add progress and handover notes
```

In a pull request, say what changed, why, and how you checked it.

## Licence

Contributions are accepted under the [GNU Affero General Public License, version 3](LICENSE), the
licence of the project. Only send work that you have the right to share under it.

## Conduct and security

See the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately, as described in
[SECURITY.md](SECURITY.md).
