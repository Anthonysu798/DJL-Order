// Fresh, migrated database per test file. Needs the docker compose Postgres (or TEST_DATABASE_ADMIN_URL in CI).
import { randomUUID } from "node:crypto";
import pg from "pg";
import { runMigrations } from "../../src/migrate/index.ts";
import { applyActorContext, type DbActorContext } from "../../src/rls/index.ts";
import { tenantSql } from "./tenantFixture.ts";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://maple:maple@localhost:54320/postgres";

export interface TestDb {
  readonly owner: pg.Client;
  readonly url: string;
  dispose(): Promise<void>;
}

export async function createTestDb(options: { fixtures?: boolean } = {}): Promise<TestDb> {
  const name = `maple_t_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const owner = new pg.Client({ connectionString: url });
  await owner.connect();
  await runMigrations(owner);
  if (options.fixtures) {
    await owner.query(tenantSql("a"));
    await owner.query(tenantSql("b"));
  }
  return {
    owner,
    url,
    async dispose() {
      await owner.end();
      // A plain drop waits up to 5 s for connections that are still closing; FORCE would cut them off, and a cut-off
      // client nobody listens to any more fails the whole run.
      await admin.query(`DROP DATABASE ${name}`).catch(() => admin.query(`DROP DATABASE ${name} WITH (FORCE)`));
      await admin.end();
    },
  };
}

/** Runs `fn` inside a transaction as `role` (app_rw by default) with the given RLS context, then rolls back. */
export async function asActor<T>(
  db: TestDb,
  ctx: DbActorContext | null,
  fn: (client: pg.Client) => Promise<T>,
  role = "app_rw",
): Promise<T> {
  await db.owner.query("BEGIN");
  try {
    await db.owner.query(`SET LOCAL ROLE ${role}`);
    if (ctx) await applyActorContext(db.owner, ctx);
    return await fn(db.owner);
  } finally {
    await db.owner.query("ROLLBACK");
  }
}
