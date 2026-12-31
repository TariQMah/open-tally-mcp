# Progress and handover

Updated 1 January 2027. Decisions and measurements are in `DESIGN.md`; working rules are in `../AGENTS.md`.
This file only tracks where the work stands.

## Handover: read this first

State at the last update of this file; `git log` shows what came after.

**Sub-agents at work** (Sonnet, medium effort; their reports arrive by themselves, do not start duplicates)

| Work | Paths | What to check when it reports |
|---|---|---|
| Tally client, round 4 | `packages/tally`, `docs/tally-notes.md` | Payee names, cheque notes and similar kept by sending unchanged lines back; reasons for locked lines; no `OTM-TEST` entries left |
| Web page polish | `apps/web` | Lucide icons, design, Tally-style keys, day-first dates, locked lines, new-duplicate warning. Look at the screenshots |
| Connect | `apps/server/src/connect`, `/connect` routes, `docs/connect-notes.md` | Real AI app settings untouched; which apps are automatic; what the web page needs |
| Installer, updates, release | `scripts`, `.github`, `main.ts`, `serve.ts`, `apps/server/src/update`, `docs/releasing.md` | Update while a bridge is open; the stable path for AI apps, to be passed to Connect; all test installs removed |

**Later on 1 January 2027:** no new sub-agents; the running ones finish, then the session ends.
- Tally client round 4: reviewed and accepted (`e746b30`). Last small piece: `changes/inspect.ts` uses `matchLines`.
- Pushed up to `3b1762a`. Everything after it still needs a clean-clone test and scan, and all but the Tally work a review.
- Web page polish: finished (`ef18709` to `2cbf8d1`), not yet reviewed. Screenshots are in `.local/web-screenshots`.
  To try in Edge or Chrome on Windows: Alt+D, Alt+G, Alt+1 to 6, F1, Ctrl+A. Not tested: screen reader, touch, AltGr.
  Open: the Log does not mark an entry that Tally saved differently.
- Connect and installer were still running. Check `git log` and `git status` for where they stopped.
- Installer: confirm that no test install (name with "Test") is left on the PC. `update/start.ts` must start the app with
  `spawnOutsideTree`, or closing an AI app can stop it in the middle of a post.

**Then, in this order**
1. Review each report: read the risky code, run the checks, fix through sub-agents.
2. Web page for Connect and for updates.
3. Try it all together: the built EXE, a real AI app and the real Tally, in the test company.
4. Accuracy tests with small models, user documentation, security review.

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
3. Accuracy tests with small cloud, local and open models.
4. User documentation, then a security review.

**Later:** Beta 2 adds GST sales/purchase and stock items.

## Needed from the owner

- Licensed TallyPrime at the office, for write tests on normal dates.
- Details of the signing tool and USB token from the colleague who releases Pulse.
- API keys or local models for the accuracy tests, when wave 3 starts.
