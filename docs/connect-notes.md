# Connect: research notes and handover

All checked on 1 January 2027. State of the code is at the end. "Verified" means read in official documentation or source code. Nothing has been confirmed by running an AI app
against our program.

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
  ([settings](https://code.claude.com/docs/en/settings)). **Not verified:** where `.claude.json` goes then, and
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

## Design agreed so far, still to build

1. `apps/server/src/connect`, with every folder and process runner injected, so tests never touch real settings.
2. Edit JSONC in place (our key only), keeping comments, order, line endings and BOM. Apps that read strict JSON
   (Claude Desktop, Claude Code, Pi) with a file that is not strict JSON: refuse.
3. Dated backup beside the file with the same access rights (they can hold secrets), keep a few; atomic write; read
   back; start again if the file changed.
4. Our entry under another path: connected, offer repair, keep the user's extra keys. Something else under our name:
   refuse to overwrite or remove it.
5. Skills: record hashes of what we wrote; refresh only an untouched copy; remove only an untouched copy. Refresh from
   `createApi` only when `Bun.isStandaloneExecutable`, so tests never run it.
6. Shared schema additions (optional fields): `restartNeeded`, `needsRepair`, `snippet` (text to copy).
7. "Test it": `POST /api/connect/:id/test`, start our own command (never an unknown one), speak JSON-RPC, call
   `tally_status`, answer `{ ok, message }`.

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

## State at stop

Done and committed: the go-between fix, and `apps/server/src/connect` (list, connect, disconnect) with the added
optional fields in the shared `ConnectClient` schema. Its tests pass; access rights copying was also tried on Windows.

Not done: the `/api/connect` routes (still an empty list; use `new Connect()` from `connect/service.ts`, and turn
`ConnectError` into an HTTP error), skill install and refresh (`skillDir` is in `apps.ts`, nothing uses it), "Test
it", and running the real `claude mcp add-json` against a temporary folder. No AI app has been tried.

At stop, `bun check` failed only in `changes/service.test.ts`, another agent's unfinished work. No Connect files are
left uncommitted.
