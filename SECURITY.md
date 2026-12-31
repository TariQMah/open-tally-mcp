# Security

## Reporting a problem

Report security problems privately, through GitHub:
<https://github.com/madrecha/open-tally-mcp/security/advisories/new>

Do not open a public issue, pull request or discussion for them.

Please say what you did, what happened, what you expected, and which version or commit you used.

**Never include real company data.** No party names, amounts, GSTIN, PAN, bank details, company
files, raw Tally responses, logs or screenshots from a real business. Make up sample data that shows
the same problem.

We do not promise a response time.

## Supported versions

Nothing has been released yet, so no version is supported. The code is in early development and is
not ready for use with real books.

## Known limits

These come from the design (section 10 and section 13 of [docs/DESIGN.md](docs/DESIGN.md)). The
protections described there are planned, and not all of them are built yet.

- An AI app that can run any command as the same Windows user could still misuse the web page, or
  call Tally directly. An optional approval PIN is planned. It reduces the first risk only.
- Tally listens on all network addresses, so other computers on your network may be able to reach it
  directly. This is true whether or not Open Tally MCP is installed.
- If your AI app uses a model on the internet, what it reads from Tally is sent to that provider.
