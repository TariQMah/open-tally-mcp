/**
 * The guidance files in `skills/`, built into the program. They are sent as MCP instructions and
 * prompts here, and installed as a skill by the Connect button.
 */
import changes from "../../../../skills/open-tally/changes-and-drafts.md" with { type: "text" };
import companyNotes from "../../../../skills/open-tally/company-notes.md" with { type: "text" };
import ledgers from "../../../../skills/open-tally/finding-ledgers.md" with { type: "text" };
import reports from "../../../../skills/open-tally/reading-reports.md" with { type: "text" };
import skill from "../../../../skills/open-tally/SKILL.md" with { type: "text" };
import vouchers from "../../../../skills/open-tally/choosing-a-voucher.md" with { type: "text" };

/** The files of the installable skill, by path inside its folder. */
export const SKILL_FILES: Readonly<Record<string, string>> = {
  "SKILL.md": skill,
  "finding-ledgers.md": ledgers,
  "choosing-a-voucher.md": vouchers,
  "reading-reports.md": reports,
  "changes-and-drafts.md": changes,
  "company-notes.md": companyNotes,
};

/** SKILL.md without its header, and without the list of files an MCP client cannot open. */
export const INSTRUCTIONS: string = skill
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
  .split("## Topics")[0]!
  .trim();

const prompt = (name: string, description: string, text: string) => ({ name, description, text });

export const PROMPTS = [
  prompt("finding-ledgers", "How to find the right ledger", ledgers),
  prompt("choosing-a-voucher", "Which voucher type to use", vouchers),
  prompt("reading-reports", "How to read reports and periods", reports),
  prompt("changes-and-drafts", "Adding, changing and deleting; drafts", changes),
  prompt("company-notes", "Using and suggesting company notes", companyNotes),
];
