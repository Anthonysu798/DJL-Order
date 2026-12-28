// Fresh, migrated database per test file (core copy; packages/db has its own) (needs docker compose Postgres or TEST_DATABASE_ADMIN_URL in CI).
import { randomUUID } from "node:crypto";
import { applyActorContext, runMigrations, type DbActorContext } from "@maple/db";
import pg from "pg";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://maple:maple@localhost:54320/postgres";

export interface TestDb {
  readonly owner: pg.Client;
  readonly url: string;
  /** A pool that connects as `role` (SET ROLE on connect), for code that opens its own transactions. */
  poolAs(role: "app_rw" | "app_system"): pg.Pool;
  dispose(): Promise<void>;
}

export async function createTestDb(): Promise<TestDb> {
  const name = `maple_t_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  const owner = new pg.Client({ connectionString: url });
  await owner.connect();
  await runMigrations(owner);
  const pools = new Map<string, pg.Pool>();
  return {
    owner,
    url,
    poolAs(role) {
      // One pool per role, however often it is asked for: a pool per call in a loop used up every connection the server has.
      const had = pools.get(role);
      if (had) return had;
      // Role set as a startup parameter, so every pooled connection is already that role before its first query.
      const pool = new pg.Pool({ connectionString: url, max: 8, options: `-c role=${role}` });
      pools.set(role, pool);
      return pool;
    },
    async dispose() {
      await Promise.all([...pools.values()].map((p) => p.end()));
      await owner.end();
      // A plain drop waits up to 5 s for connections that are still closing; FORCE would cut them off, and a cut-off
      // client nobody listens to any more fails the whole run.
      await admin.query(`DROP DATABASE ${name}`).catch(() => admin.query(`DROP DATABASE ${name} WITH (FORCE)`));
      await admin.end();
    },
  };
}

/** Runs `fn` inside a transaction as `role` with the given RLS context, then rolls back. */
export async function asActor<T>(db: TestDb, ctx: DbActorContext | null, fn: (client: pg.Client) => Promise<T>, role = "app_rw"): Promise<T> {
  await db.owner.query("BEGIN");
  try {
    await db.owner.query(`SET LOCAL ROLE ${role}`);
    if (ctx) await applyActorContext(db.owner, ctx);
    return await fn(db.owner);
  } finally {
    await db.owner.query("ROLLBACK");
  }
}
