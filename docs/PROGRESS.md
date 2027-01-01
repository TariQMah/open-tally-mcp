# Progress and handover

Updated 1 January 2027. Decisions and measurements are in `DESIGN.md`; working rules are in `../AGENTS.md`.
This file only tracks where the work stands.

## Handover: read this first

State at the last update of this file; `git log` shows what came after.

**Done and on GitHub up to `120f15a`** (both GitHub builds passed on `c77872b`, including the first release build)
- All work of the first night, reviewed. The faults found were fixed.
- Connect on the server and its screen, and the updates screen. Tried only with made-up data: no AI app yet.
- Installer: install, update and uninstall proven on Windows with unsigned test builds. See `releasing.md`.
- Logo: a ledger T-account in the app's blue, chosen by the owner. Files and how to make them: `assets/logo`.

- Icon near the clock, asked for by the owner, and the logo on the EXE, installer and shortcut: built, tested on Windows,
  reviewed. It is a second process of the same EXE (`open-tally-mcp.exe tray`), because Bun calls its Windows access
  (`bun:ffi`) experimental and a fault there must never stop a post. By hand, the owner still has to try: a real click
  and menu, Win+B, sign out and in, and dragging the icon out of the `^` area.

**Then, in this order**
1. Try it all together: the built EXE, a real AI app and the real Tally, in the test company. OpenCode is on the
   owner's PC and has a Connect button; Claude Desktop is not installed there. The test company is a copy of real books,
   so ask the owner which AI model may read it.
2. Accuracy tests with small models, user documentation (drag the icon out of the `^` area; press Disconnect before
   uninstalling), security review.
3. Smaller: update the GitHub build steps that use Node 20; let the server mark log entries Tally saved differently.

**Review and push**
- Test a clean clone: `bun install --frozen-lockfile`, then the four checks and `bun run build:web`, in parallel.
- Scan with `python3 -I .local/scan.py origin/main..main`. Known harmless matches are listed in
  `.local/scan-notes.txt`. No AI credit lines in commits.
- Push only the reviewed commit: `git push origin <commit>:main`. The owner has allowed regular pushes of reviewed work.
- Leftover test entries: bundle `.local/leftover-check.ts` and run it with Windows Bun, giving the company name from
  `.local/test-company.txt`. Ask Tally for one month at a time, never for all years.

**What the owner asked for**
- Ask questions with the question tool, and raise suggestions that may not be a good option.
- The owner restarts Tally when it stops answering; tell them what was sent. Testing on it is fine.
- Commit as work progresses. Rules live in `AGENTS.md`, not `CLAUDE.md`.
- The Renovate pull request on GitHub is untouched; the owner has not decided.
- Shortcut keys in the web page still need a try in Chrome or Edge on Windows by the owner.

## How the work is run

The main session orchestrates. Sub-agents (Sonnet, medium effort) do the building, each with its own paths.
The orchestrator checks each report against the code and test results before starting the next wave.
Work is committed in small steps as it progresses. Sub-agents never push.

Public repository: `madrecha/open-tally-mcp`, created 1 January 2027. The owner allows pushing reviewed work regularly. Only the
orchestrator pushes, after scanning files and history for private data.

Before every push: scan files, history and commit messages for private data and AI credit lines.

## Done

- Requirements agreed with the owner, and design approved.
- Checked on the owner's Windows PC: Bun EXE with Velopack, SQLite and web server; AOT; XML against ODBC.
- Git repository created, with the design and contributor rules.

## Wave 1

Scaffold: reviewed on 1 January 2027. All four checks pass (49 tests). Two additions to the shared types were
made after review: a draft `revision`, so an approval applies only to what the user saw, and the web page login contract.

Public project files (README, security, contributing, conduct, support, changelog, issue forms): reviewed.

Tally client: reviewed. All checks pass (93 tests). Its author reports 70 checks passing on the real Tally in
Education mode, and no test ledgers remain. Findings are in `tally-notes.md`. To fix:
- A search over all years froze Tally for minutes. Read month by month, with a limit, and never send one huge request.
- Refuse to alter an entry holding any list we do not know, not only the ones we know are unsupported.
- After a write, compare bank, bill, narration and reference details too.
- Ledger address and GST details carry dates. Change the entry in force, and keep the registration type.
- If removing a stray duplicate fails, say so.
- Stock summary is missing.
- Drafts must store Tally's `alterId` and the entry date.

| Agent | Paths | Scope |
|---|---|---|
| Scaffold and shared types | root config, `packages/shared`, `apps/*`, `skills/README.md`, `scripts`, `.github` | Workspace, licence, schemas, minimal server and web app, normal and AOT EXE build, CI file |
| Tally client | `packages/tally`, `docs/tally-notes.md` | XML transport, reads, writes proven on the real Tally, fake Tally for tests. Only this agent may use the real Tally |

Review: run `bun fmt --check`, `bun lint`, `bun check`, `bun test`; read `docs/tally-notes.md`; confirm no
`OTM-TEST` entries remain in Tally; confirm no real party names or figures were committed.

## Wave 2: started 1 January 2027

| Agent | Paths | Scope |
|---|---|---|
| Tally client, second round | `packages/tally`, `docs/tally-notes.md` | Cause of the freeze, then the fixes above. Only this agent may use the real Tally |
| Server core | `apps/server` except `src/mcp`, `packages/shared`, `scripts/build-exe.ts` | Item 1 below |
| MCP | `apps/server/src/mcp`, `skills` | Item 2 below |
| Web page | `apps/web` | Item 3 below |

Status:
- Freeze: caused by our request. Tally reads the whole requested period whatever the filter says, and carries on after
  the client gives up. Details in `tally-notes.md`. Fixed: long periods are read in short pieces.
- Tally client: second round reviewed. Third round: mailing name, read-back for ledgers, advances shown apart from
  bills, and how many real entries can be edited.
- MCP tools, bridge and skills: reviewed and complete for wave 2. Still to do later: accuracy tests with real small
  models, and a check that closing an AI app does not also close the background program.
- Server core: reviewed and complete, including new-duplicate warnings at approval and backups that expire.
- Not yet tried together: the built EXE, an AI app and the real Tally. Do this when the Tally client work is finished.
- Web page: both rounds reviewed. The polish round (Lucide icons, design, keyboard, day-first dates) is in progress.

## Next

**Wave 2** (after wave 1 is reviewed)
1. Server core: SQLite with Drizzle migrations (tested from an older database, in both EXE builds), company notes, settings, change workflow (draft, approve, re-check, post, read back), log and
   retention, HTTP API, web page login, Host/Origin checks, approval PIN.
2. MCP: v2 server over HTTP, older handshake accepted, `mcp` stdio bridge, the twelve tools, skills.
3. Web page: Home, Approvals, Companies, Log, Settings.

Carry into wave 2:
- The EXE hides its console window. Prove the `mcp` stdio bridge works from the built EXE, normal and AOT.
- AOT places embedded files differently from the normal build. Test both.
- On start, a draft left in `posting` by a crash becomes `unknown`, and Tally is searched before any retry.
- Refuse to edit an entry that has details we cannot represent, so nothing is silently lost.
- CI has never run, and the web pages are placeholders not yet viewed in a browser.

**Web page polish** (requested by the owner; a new sub-agent, after the web page's second round is committed)
- Lucide icons in place of the present ones, bundled locally, only the icons used.
- A better looking and more consistent design: spacing, typography, hierarchy, denser tables, clearer states.
- Work without a mouse, in the manner of TallyPrime, because the users know Tally:
  - keys Tally users know where the browser allows it: `Alt+G` go to, `Ctrl+A` accept, `Esc` back, `Enter` next field
    or open, arrows to move in lists, `Alt+D` delete;
  - the key shown on or beside each button, and a list of all keys on `?` or `F1`;
  - never take over keys the browser needs (`Ctrl+T`, `Ctrl+W`, `F5`, `F12`), nor single letters while typing;
  - approving or deleting by key still shows the entry first and asks once; holding a key down never approves two.
- Screen readers, 200% zoom, dark mode and the strict content security policy keep working.

**Wave 3** (items 1 and 2 started on 1 January 2027, because they do not touch the remaining wave 2 work)
1. Connect buttons: Claude Desktop, Claude Code, OpenCode, Pi; settings backup; copy-paste steps for others.
2. Velopack installer and updates, start at login, release command for the signing PC. Test an update while the
   `mcp` bridge is open.
2. Accuracy tests with small cloud, local and open models.
4. User documentation, then a security review.

**Later:** Beta 2 adds GST sales/purchase and stock items.

## Needed from the owner

- Licensed TallyPrime at the office, for write tests on normal dates.
- Details of the signing tool and USB token from the colleague who releases Pulse.
- API keys or local models for the accuracy tests, when wave 3 starts.
