// Connection pool for app roles. Each process gets its own credentials (app_rw for api/mcp, app_system for worker).
import pg from "pg";

export function createPool(connectionString: string, max = 10): pg.Pool {
  return new pg.Pool({ connectionString, max, statement_timeout: 5_000, idle_in_transaction_session_timeout: 10_000 });
}
