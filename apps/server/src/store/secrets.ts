import type { Database } from "bun:sqlite";

export type SecretName = "mcp_token" | "pin_hash" | "pin_attempts";

export class SecretStore {
  constructor(private readonly db: Database) {}

  get(name: SecretName): string | null {
    const row = this.db
      .query<{ value: string }, [string]>("SELECT value FROM secrets WHERE name = ?")
      .get(name);
    return row?.value ?? null;
  }

  set(name: SecretName, value: string): void {
    this.db
      .query(
        "INSERT INTO secrets (name, value) VALUES (?, ?) " +
          "ON CONFLICT (name) DO UPDATE SET value = excluded.value",
      )
      .run(name, value);
  }

  remove(name: SecretName): void {
    this.db.query("DELETE FROM secrets WHERE name = ?").run(name);
  }
}
