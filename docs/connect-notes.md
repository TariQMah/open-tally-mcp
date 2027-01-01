# Connect: research notes and handover

All checked on 1 January 2027. State of the code is at the end. "Verified" means read in official documentation or source code. Only OpenCode has been run against our program (see the end).

## The command to put in settings files

Installed builds must have AI apps start the expanded, absolute form of
`%LOCALAPPDATA%\OpenTallyMCP\bin\open-tally-mcp.exe` with the single argument `mcp`,
as `bridgeCommand()` in `apps/server/src/update/locations.ts` returns it. It is a copy outside the install
folder, because Velopack's updater ends every process running from the install folder (reported by the installer
work; not checked here).

Older entries that point elsewhere
(`...\current\open-tally-mcp.exe`, or the stub above it) should be offered a repair.

## Apps to connect automatically

### Claude Desktop

- File: `%APPDATA%\Claude\claude_desktop_config.json`, key `mcpServers.<name>` with `command` and `args`. Restart
  needed: quit completely and reopen ([MCP guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers)).
- Store (MSIX) install: a user report says it reads
  `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\claude_desktop_config.json`
  ([issue 29100](https://github.com/anthropics/claude-code/issues/29100)). **Not official.** By Windows' rules for
  packaged apps the private copy is read first, then the real `%APPDATA%` file
  ([flexible virtualization](https://learn.microsoft.com/en-us/windows/msix/desktop/flexible-virtualization); seen
  only as a search summary). **Needs a real install to confirm.**
- Skills: uploaded as a ZIP inside the app; no local skills folder found
  ([help article](https://support.claude.com/en/articles/12512180-using-skills-in-claude)). Our MCP instructions and
  prompts cover it.
- Tool timeout: no documented setting. User reports of a limit near 4 minutes or 60 seconds, **not verified**.

### Claude Code

- User scope is in `~/.claude.json` (`%USERPROFILE%\.claude.json`), key `mcpServers`
  ([MCP](https://code.claude.com/docs/en/mcp)). Entry: `{"type":"stdio","command":"...","args":["mcp"]}`.
- `claude mcp add-json --scope user <name> '<json>'`, `claude mcp remove <name>`.
- Tool timeout: about 28 hours unless `MCP_TOOL_TIMEOUT` or a per-server `timeout` says otherwise; startup 30 s. No
  timeout field is needed.
- On Windows it closes the server's stdin, then ends its process tree after 300 ms if still running (same page).
- Skills: `~/.claude/skills/<name>/SKILL.md`, picked up without restart
  ([skills](https://code.claude.com/docs/en/skills)). `CLAUDE_CONFIG_DIR` moves the `.claude` folder
  ([settings](https://code.claude.com/docs/en/settings)). Seen with the real command (2.1.358, Linux): with
  `CLAUDE_CONFIG_DIR` set, `.claude.json` is inside that folder, otherwise in the home folder. **Not verified:**
  whether a running session sees a new server without restart (tell users to restart).
- Recommendation: use the `claude` command when `claude.exe` is found. Claude Code rewrites `~/.claude.json` while
  running, so its own command is safer than editing. Avoid passing JSON through the npm `.cmd` shim.

### OpenCode

- Global folder `~/.config/opencode` on Windows too (XDG), files `opencode.json` or `opencode.jsonc`, comments and
  trailing commas allowed ([config](https://opencode.ai/docs/config/),
  [v2.7.0 source](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/util/src/global-roots.ts)).
- **Two formats.** Current docs and 2.x: `mcp.servers.<name>`, `disabled`
  ([MCP](https://opencode.ai/docs/mcp-servers/)). 1.x (npm `opencode-ai` 1.19.6): `mcp.<name>`, `enabled`. 2.x also
  reads the 1.x form
  ([normalize.ts](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/config/normalize.ts)).
  Entry: `{"type":"local","command":["<exe>","mcp"]}`.
- So: write under `mcp.servers` when the file already has it, otherwise the 1.x form, which both read.
- Timeout: 1.x `timeout` is a number in ms; its schema says the default is 5 s, so set `300000`. 2.x tool default is
  12 hours, startup 30 s; `timeout` is an object, and a 1.x number is converted. 2.x `codemode: false` exposes tools
  directly; do not add it to a 1.x entry.
- Skills: `~/.config/opencode/skills/<name>/SKILL.md`; also reads `~/.claude/skills` and `~/.agents/skills`; hidden
  files are ignored ([skills](https://opencode.ai/docs/skills/)).
- Restart: not verified; tell users to restart.

### Pi

- Pi 0.99 and later has MCP built in: `~/.pi/agent/mcp.json` (or `PI_CODING_AGENT_DIR`), key `mcpServers`, strict
  JSON; `/reload` after outside changes
  ([docs/mcp.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md), package 1.12.0).
- `pi-mcp-adapter` 7.0.1 replaces the built-in and reads the same file on Pi 0.99+, so **one entry serves both**
  ([configuration](https://github.com/nicobailon/pi-mcp-adapter/blob/main/docs/configuration.md)). Older Pi is not
  covered by that file; the steps should ask to update.
- Entry: `{"command":"...","args":["mcp"],"timeout":300,"exposure":"direct"}`. `timeout` is in seconds (default 60).
  `direct` declares the tools to the model; the adapter maps both.
- Skills: `~/.pi/agent/skills/<name>/SKILL.md`; also `~/.agents/skills`
  ([skills](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md)).

### Detecting installs (proposed, not verified beyond the docs above)

Claude Desktop: `%APPDATA%\Claude` or `%LOCALAPPDATA%\Packages\Claude_*` (an installed claude.ai web app has a
different package name and must not match). Claude Code: `~/.claude.json` or `claude.exe`. OpenCode:
`~/.config/opencode` or its program. Pi: `~/.pi/agent` or its program.

## Copy-paste steps only

| App | Where | Format | Source |
|---|---|---|---|
| Cursor | `~/.cursor/mcp.json` | `mcpServers`, `command`, `args` | [docs](https://docs.grok.com/build/agents-window/mcp): `https://cursor.com/docs/context/mcp` answers 308 to it (checked) |
| VS Code | Command "MCP: Open User Configuration" | `servers`, `"type":"stdio"`; the page calls this the older harness and points new Copilot setups to `~/.copilot/mcp-config.json` with `mcpServers` | [docs](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) |
| Codex and ChatGPT desktop | `~/.codex/config.toml` | `[mcp_servers.name]`, `command`, `args`, `tool_timeout_sec` (default 60) | [docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) |
| Gemini CLI | `~/.gemini/settings.json` | `mcpServers`, `timeout` in ms (default 10 minutes) | [docs](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md) |
| LM Studio | Program tab, Install, Edit mcp.json | `mcpServers` | [docs](https://lmstudio.ai/docs/app/mcp) |
| Cline | MCP Servers icon, Configure, Configure MCP Servers | `mcpServers`, `command`, `args` | [docs](https://docs.cline.bot/mcp/configuring-mcp-servers) |

Windsurf is now Devin Desktop; its [MCP page](https://docs.devin.ai/desktop/cascade/mcp) gives no Windows path or
format, so **leave it out until verified**.

## How it works (`apps/server/src/connect`)

- Every folder and process runner is injected, so tests never reach real settings.
- Settings files are edited in place (our key only), keeping comments, order, line endings and BOM. Apps that read
  strict JSON (Claude Desktop, Claude Code, Pi) with a file that is not strict JSON are refused.
- A dated backup with the same access rights (three are kept), then one atomic replace. The file is compared again
  before every try; a change starts the work over. Refused: read-only, not UTF-8, over 64 MB, or a link to a missing
  file.
- Our entry under another path is "connected, repair offered", keeping the user's extra keys. Anything else under our
  name is never overwritten or removed.
- Skills (`skill.ts`): `.open-tally-mcp.json` beside the files records their hashes. Only an untouched copy is
  refreshed or removed; a changed or deleted file counts as touched. Connect installs, Disconnect removes, and the
  installed program refreshes at start. Content is `SKILL_FILES` from `mcp/skills.ts`.
- "Test it" (`check.ts`): for an app with a current entry, starts our own command (never one read from a file),
  initializes, calls `tally_status`, and stops it. 30 s limit; ended if it has not stopped 3 s after its input closes.
  It proves the program and Tally, **not** that the AI app loaded the entry.

OpenCode also reads `~/.claude/skills`, so with Claude Code connected too it finds two copies of `open-tally`. Not
checked what it does then.

## Process tree check (done, 1 January 2027)

Tested on Windows with a harmless parent. "Direct" is a plain detached start; "go-between" starts the app through a
process that exits at once, which `mcp/bridge.ts` now does (`spawnOutsideTree`).

| The AI app ends the server with | Direct | Go-between |
|---|---|---|
| Tree kill (`taskkill /T`, which Claude Code describes) | app ends | app stays |
| Job object, kill on close, silent breakaway (what libuv and so Node use) | app stays | app stays |
| Job object, kill on close, no silent breakaway | app ends | **app ends** |

**Remaining limit:** the last row. No AI app is known to do this; none was tested. The libuv job does allow silent
breakaway ([process.c](https://github.com/libuv/libuv/blob/v1.x/src/win/process.c)). Store (MSIX) Claude Desktop
has not been checked. Starting through WMI (`Win32_Process.Create`) survived all three, but needs PowerShell and
antivirus programs often flag it, so it was not used.

## State

Built: the `/api/connect` routes, connect, repair, disconnect, skills and "Test it", with tests. The bridge test runs
the real bridge against a stand-in app and a pretend Tally. `claude mcp add-json` and `remove` were run for real
against a temporary home on Linux, through `Connect`.

Tried on 1 January 2027 on Windows with OpenCode 2.7.0, the installed EXE and a real TallyPrime: Connect added only
our entry (comments and order kept, backup with the same rights), "Test it" passed, and the model used the tools and
the skill. With a second copy of the skill in `~/.claude/skills`, OpenCode listed one, from its own folder. OpenCode's
background service started our bridge at once, without a restart. When a project denies reading outside its folder,
the skill's topic files cannot be opened; `SKILL.md` and the tool descriptions have to be enough.

Not proven: no other AI app has been tried. Not run on Windows: the `claude.exe` path and the skill refresh of an
EXE. Claude Code's command is looked for only in
`~/.local/bin`; otherwise the file is edited.
