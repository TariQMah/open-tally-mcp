/**
 * Writes the migrations in `drizzle/` into a TypeScript file, so they are inside the EXE.
 * Run by `bun run db:generate`; a test fails when the file is out of date.
 */
import { join } from "node:path";

import { renderMigrations } from "./render-migrations.ts";

const root = join(import.meta.dir, "..");
await Bun.write(
  join(root, "src/db/migrations.generated.ts"),
  renderMigrations(join(root, "drizzle")),
);
