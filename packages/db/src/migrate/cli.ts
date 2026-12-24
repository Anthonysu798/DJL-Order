// pnpm db:migrate — runs as the table-owner role (MIGRATION_DATABASE_URL), never as app_rw.
import pg from "pg";
import { runMigrations } from "./runMigrations.ts";

const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Set MIGRATION_DATABASE_URL (or DATABASE_URL for local dev).");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
// specs/13 §5.2: give up quickly instead of queueing every customer behind a lock, and never run without an end.
await client.query("SET lock_timeout = '5s'; SET statement_timeout = '15min'");
try {
  const report = await runMigrations(client);
  console.log(`Migrations applied: ${report.applied.length ? report.applied.join(", ") : "none"} (${report.skipped.length} already applied)`);
} finally {
  await client.end();
}
