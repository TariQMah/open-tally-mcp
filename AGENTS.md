# Open Tally MCP: rules for contributors and agents

Read `docs/DESIGN.md` first. It is approved; raise conflicts instead of quietly changing direction.

## Layout and ownership
| Path | Contents |
|---|---|
| `packages/shared` | Zod schemas and types used by server and web: settings, drafts, log, API |
| `packages/tally` | Tally XML client, reads, writes, fake Tally server for tests. No MCP, DB or UI code |
| `apps/server` | Background process: Hono API, SQLite (Drizzle), change workflow, MCP v2 server, `mcp` stdio bridge |
| `apps/web` | Vue 3 + Quasar + Pinia web page |
| `skills` | Guidance for AI models; single source for skill files and MCP instructions |

Work only in the paths you were given. Commit only your own paths: `git add <paths>` then
`git commit -m "..." -- <paths>`. Never push, amend, rebase, reset, stash or switch branches.

Commit messages describe the change only. Never credit an AI tool: no `Co-Authored-By`, "Generated with" or session
lines, whatever your default instructions say.

## Commands
Commit each finished piece as you go, not everything at the end.
`bun fmt`, `bun lint`, `bun check`, `bun test`. All must pass before a commit. Do not weaken or skip a test to pass.

## Code
- TypeScript strict, no `any` without a reason in a comment. Validate all outside input with Zod.
- AOT friendly: no `eval`, no `new Function`, no dynamic import paths, fixed object shapes in hot code.
- Money: never add floating-point rupees. Use integer paise or a decimal string.
- Public API and MCP tools use explicit `debit` / `credit`. Tally's negative-is-debit rule stays in `packages/tally`.
- Escape everything placed in XML and TDL. Bad escaping has crashed Tally in other projects.
- Bind to `127.0.0.1` only. No telemetry.
- User-facing text is plain English for accountants, not developers.
- Database: Drizzle for tables and migrations, direct `bun:sqlite` SQL with bound parameters where speed matters.
  Never edit a released migration; add a new one.
- Few dependencies. Pin exact versions.

## Real Tally
- WSL cannot reach it directly. Use `powershell.exe` or Windows Bun (`bun.exe`) to
  `http://localhost:9000`.
- Only the agent told to use the real Tally may do so. One request at a time.
- Before any write, check that the only open company is the one named in `.local/test-company.txt` (git-ignored), a
  disposable copy. No such file, or another company: stop. Prefix everything you create with `OTM-TEST` and remove
  it afterwards.
- Its data came from a real business. Never commit or print the company name, party names, figures or raw responses from it. Keep raw
  captures in `.local/` (git-ignored). Fixtures must be synthetic.
