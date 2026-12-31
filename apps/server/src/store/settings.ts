import { SettingsSchema, type Settings, type SettingsUpdate } from "@otm/shared";
import { eq } from "drizzle-orm";

import type { Db } from "../db/open.ts";
import { settings } from "../db/schema.ts";
import type { SecretStore } from "./secrets.ts";

export class SettingsStore {
  constructor(
    private readonly db: Db,
    private readonly secrets: SecretStore,
  ) {}

  /** Damaged settings stop the app: falling back to defaults could loosen the mode. */
  get(): Settings {
    const row = this.db.orm.select().from(settings).where(eq(settings.id, 1)).get();
    const stored: unknown = row ? JSON.parse(row.data) : {};
    return {
      ...SettingsSchema.parse(stored),
      approvalPinEnabled: this.secrets.get("pin_hash") !== null,
    };
  }

  update(change: Omit<SettingsUpdate, "pin">): Settings {
    const next = SettingsSchema.parse({ ...this.get(), ...change });
    const data = JSON.stringify(next);
    this.db.orm
      .insert(settings)
      .values({ id: 1, data })
      .onConflictDoUpdate({ target: settings.id, set: { data } })
      .run();
    return this.get();
  }
}
