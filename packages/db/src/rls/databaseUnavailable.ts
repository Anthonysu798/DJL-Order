// EC-223: tells "Postgres can't be reached right now" (restart, failover, no free connection) from a real bug. The
// transaction never committed, so the same request can be sent again.
const NETWORK = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EHOSTUNREACH"]);
/** 08xxx connection errors, 57P01–57P03 shutdown or starting up, 53300 too many connections. */
const SQLSTATE = /^(08|57P0[1-3]|53300)/;

export function databaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && (NETWORK.has(code) || SQLSTATE.test(code))) return true;
  return /^(timeout exceeded when trying to connect|Connection terminated)/.test(error.message);
}
