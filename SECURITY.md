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

## What the program does to protect you

This describes the code as it is now. It has had no independent security audit, and much of it has
not been tried on a real Windows PC.

- It accepts connections from your own computer only, and refuses requests made by other websites.
- The web page is opened by the app with a one-time link. The page and AI apps use separate
  credentials, both replaced each time the program starts. No AI tool can approve an entry.
- Before the parts of the program (the link to AI apps, a second start and the icon near the clock)
  send anything to the running app, or believe its reply, the app has to show that it is the app.
- In Write after Approval mode, nothing changes in Tally until you approve it. A new entry that
  looks like a duplicate waits for approval in Direct Write mode too.
- Invisible characters are removed from text, and an AI's suggestion for a company note is not used
  until someone accepts it.
- An installed copy installs an update only if its program files are signed by Madrecha Solutions
  Private Limited.
- No usage tracking. The program itself contacts only Tally and GitHub (for updates).

## The approval PIN

The PIN is optional. When it is set, it is needed to approve an entry, to change a setting so that
AI apps may do or see more (such as a less strict mode), to keep the log for a shorter time, to
change the Tally address, to delete log entries, and to change or remove the PIN. Five wrong tries
lock it for 15 minutes, and each further round doubles that, up to 24 hours.

The PIN does **not** protect company notes: anyone using the web page can add, change, accept or
delete a note without it. Accepted notes are given to AI apps in every chat, so check them from time
to time. Making the settings stricter and rejecting an entry do not need the PIN either.

### Resetting a forgotten PIN

A forgotten PIN can be removed from the web page, by answering boxes on the computer itself. A
plain **Yes** or **No** question comes first. After Yes, Windows confirms the user: with Windows
Hello, or, where Hello is not set up, with the password of the Windows account the app runs as.

- The boxes are shown, and the check is made, by a short-lived process that the app starts itself.
  The app believes only that process's own output; no request to the web page can give the answer.
  A program that controls only your browser cannot press Yes.
- No is the default, and a Yes within a second and a half does not count, so that typing does not
  answer it by accident.
- A password is checked by Windows. The short-lived process holds it for that check and then clears
  it. It is not saved, logged, put on a command line or sent to the web page or anywhere else.
- Only the PIN and its lock are removed, and Direct Write goes back to Write after Approval. A notice
  stays on the web page until read, and the date of the last reset stays in Settings.
- A reset can be asked for three times in 15 minutes.

It does not protect against:

- **A program that can control your whole desktop** (mouse and keyboard, not only the browser),
  such as an AI app with computer use. It can press Yes. With Windows Hello face recognition, Windows
  may then accept your face without a key press if you are at the PC. The notice on the web page is
  how you would know.
- **Someone who knows your Windows password or Windows Hello PIN.**
- **Programs running as the same Windows user** (see below). They do not need the reset: they can
  remove the PIN from the app's files, and could show a box of their own that looks like Windows'.

## What the program cannot protect against

- **Programs running as the same Windows user as you**, or with administrator rights. This includes
  an AI app that can run any command. Such a program can read this app's files (which are not
  encrypted), use the web page as you would, or call Tally directly. The PIN makes some of this
  harder, but do not rely on it against such a program.
- **A shared computer, while this app is not running.** Another user's program could answer at the
  web page's address and show a page that looks like this one. Your browser cannot tell the
  difference. Open the page from the icon near the clock or the Start menu, not from a bookmark or
  an old tab, and do not type the PIN into a page left open from before. Such a program could also
  stop this app from starting.
- **Tally itself.** Tally listens on all network addresses, so other computers on your network, and
  other users of this computer, may be able to reach it directly. This is true whether or not Open
  Tally MCP is installed.
- **Your AI provider.** If your AI app uses a model on the internet, what it reads from Tally is
  sent to that provider.
- **Misleading text.** Text in Tally entries and company notes is read by the AI, which may be
  misled by it. Read each entry before you approve it. In Direct Write mode there is no such check.
