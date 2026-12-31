/** Whether Tally runs in Education mode, which restricts entry dates. */
import { TallyError, type TallyClient } from "@otm/tally";

const KEEP_MS = 10 * 60_000;

export class EducationCheck {
  #kept: { key: string; at: number; value: boolean } | undefined;

  constructor(private readonly client: () => TallyClient) {}

  /** `null` when it cannot be told. */
  async read(company: string | undefined): Promise<boolean | null> {
    if (company === undefined) return null;
    const client = this.client();
    const key = `${client.transport.url}\n${company}`;
    if (this.#kept?.key === key && Date.now() - this.#kept.at < KEEP_MS) return this.#kept.value;
    let value: boolean;
    try {
      // The 15th is one of the days Education mode ignores.
      const date = `${new Date().getFullYear()}-01-15`;
      await client.requireDates(company, { from: date, to: date });
      value = false;
    } catch (failure) {
      if (!(failure instanceof TallyError)) throw failure;
      if (failure.code !== "invalid" || !failure.message.includes("Education")) return null;
      value = true;
    }
    this.#kept = { key, at: Date.now(), value };
    return value;
  }
}
