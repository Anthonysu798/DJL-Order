// Readiness (specs/13 §4): the database answers and has the newest migration this build knows. Migrations run in order,
// so the newest one stands for all. A database that is further ahead is fine: that is what a rollback looks like (§5.4).
import type { Pool } from "pg";
import { loadMigrations } from "./files.ts";

export function databaseReady(pool: Pick<Pool, "query">, newest: string | undefined = loadMigrations().at(-1)?.version): () => Promise<boolean> {
  return async () => {
    try {
      const { rows } = await pool.query<{ ok: boolean }>("SELECT public.schema_has_migration($1) AS ok", [newest ?? ""]);
      return rows[0]?.ok === true;
    } catch {
      return false; // unreachable, or older than the check itself
    }
  };
}
