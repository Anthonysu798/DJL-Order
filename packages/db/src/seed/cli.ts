// pnpm db:seed [--profile=dev] — local and CI databases. Idempotent.
// Staging takes the "review" profile only (the test kitchen and the reviewers' account, specs/12 §2), without any staff role, and only
// when somebody types its host: MAPLE_ENV=staging SEED_STAGING_HOST=<host> pnpm db:seed --profile=review
import pg from "pg";
import { PROFILES, seedProfile, type SeedProfile } from "./profiles.ts";

const profile = process.argv.find((a) => a.startsWith("--profile="))?.split("=")[1] ?? "dev";
if (!(PROFILES as readonly string[]).includes(profile)) {
  console.error(`Unknown profile '${profile}'. Use one of: ${PROFILES.join(", ")}.`);
  process.exit(1);
}
const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Set MIGRATION_DATABASE_URL (or DATABASE_URL).");
  process.exit(1);
}
const host = new URL(url).hostname;
const local = ["localhost", "127.0.0.1", "::1", "postgres"].includes(host) && process.env.MAPLE_ENV !== "production";
const staging = !local && process.env.MAPLE_ENV === "staging" && profile === "review" && process.env.SEED_STAGING_HOST === host;
if (!local && !staging) {
  console.error("Refusing to seed a non-local database.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  // The host is typed by a person and can be the wrong one: a database that has taken real money is never staging.
  if (staging && (await client.query("SELECT 1 FROM orders WHERE livemode LIMIT 1")).rowCount) throw new Error("This database has real orders, so it is not staging. Nothing was changed.");
  await seedProfile(client, profile as SeedProfile, { staff: local });
  await client.query("COMMIT");
  console.log(`Seeded profile '${profile}'.`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
