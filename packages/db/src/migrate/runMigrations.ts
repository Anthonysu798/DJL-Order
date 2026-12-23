// Forward-only migration runner: one transaction per file, advisory lock, refuses edited history.
import type { ClientBase } from "pg";
import { loadMigrations, type MigrationFile } from "./files.ts";

const LOCK_KEY = 73_112_026; // arbitrary constant shared by every runner instance

export interface MigrationReport {
  readonly applied: string[];
  readonly skipped: string[];
}

export async function runMigrations(client: ClientBase, files: MigrationFile[] = loadMigrations()): Promise<MigrationReport> {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
  try {
    const { rows } = await client.query<{ version: string; checksum: string }>("SELECT version, checksum FROM schema_migrations");
    const done = new Map(rows.map((r) => [r.version, r.checksum]));
    const report: MigrationReport = { applied: [], skipped: [] };
    for (const file of files) {
      const previous = done.get(file.version);
      if (previous !== undefined) {
        if (previous !== file.checksum) {
          throw new Error(`Migration ${file.version} was edited after it was applied. Add a new migration instead.`);
        }
        report.skipped.push(file.version);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(file.sql);
        await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [file.version, file.checksum]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file.version} failed: ${(error as Error).message}`, { cause: error });
      }
      report.applied.push(file.version);
    }
    return report;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
  }
}
