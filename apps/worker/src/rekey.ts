// pnpm --filter @maple/app-worker rekey [--check] — moves stored personal details to the new PII key (docs/runbooks/leaked-key.md).
// Needs PII_KEY_HEX (new), PII_KEY_PREVIOUS_HEX (old) and MIGRATION_DATABASE_URL (table owner). Prints counts only.
import { piiRing, rekeyPii } from "@maple/core";
import pg from "pg";

const checkOnly = process.argv.includes("--check");
const { MIGRATION_DATABASE_URL: url, PII_KEY_HEX: next, PII_KEY_PREVIOUS_HEX: previous } = process.env;
if (!url || !next || !previous) {
  console.error("Set MIGRATION_DATABASE_URL, PII_KEY_HEX (new key) and PII_KEY_PREVIOUS_HEX (old key).");
  process.exit(2);
}
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const report = await rekeyPii(pool, piiRing(next, previous), { checkOnly });
  for (const r of report) console.log(`${r.column}: ${r.changed} ${checkOnly ? "to change" : "changed"}, ${r.current} already on the new key, ${r.unreadable} unreadable`);
  const left = report.reduce((n, r) => n + r.unreadable + (checkOnly ? r.changed : 0), 0);
  console.log(left === 0 ? "Done. Everything is on the new key." : checkOnly ? `${left} still need the old key.` : `${left} could not be opened with either key. Keep the old key and find out why.`);
  process.exitCode = left === 0 ? 0 : 1;
} finally { await pool.end(); }
