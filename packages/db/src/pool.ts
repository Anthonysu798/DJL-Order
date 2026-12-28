// Connection pool for app roles. Each process gets its own credentials (app_rw for api/mcp, app_system for worker).
import pg from "pg";

/** `statementTimeoutMs`: longer for the worker, whose sweeps and checks read whole tables; nobody waits for them. */
export function createPool(connectionString: string, max = 10, statementTimeoutMs = 5_000): pg.Pool {
  return new pg.Pool({ connectionString, max, statement_timeout: statementTimeoutMs, idle_in_transaction_session_timeout: 10_000 });
}
