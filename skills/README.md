# Skills

Guidance that helps AI models use Open Tally MCP correctly. One set of files, delivered two ways:
installed as a skill where the AI app supports that, and sent as MCP server instructions and
prompts everywhere else.

`open-tally/SKILL.md` holds the rules; without its header and topic list it is also the server
instructions. The other files are topics, one prompt each. `apps/server/src/mcp/skills.ts` builds
them into the program.

Keep them plain and short, so that a small model can hold them. Do not describe anything that is not
available yet.
