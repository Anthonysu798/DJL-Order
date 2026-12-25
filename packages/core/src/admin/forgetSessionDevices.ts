// 0066, SEC-013: a session that is ended forgets its browser name and address in the same statement (a trigger).
// One that only runs out is never updated, so the worker clears it here: both are personal data, and nobody can be
// shown a session that has expired. The audit log keeps the sign-in address of console sessions on its own terms.
import type { PoolClient } from "pg";
import { inSystemTx } from "../payments/index.ts";
import type { AdminDeps } from "./adminAccess.ts";

/** Worker: how many expired sessions had their device record cleared. */
export async function forgetExpiredSessionDevices(deps: Pick<AdminDeps, "pool" | "clock">): Promise<number> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx: PoolClient) => (await tx.query(
    "UPDATE web_sessions SET user_agent = NULL, created_ip = NULL WHERE expires_at < $1 AND (user_agent IS NOT NULL OR created_ip IS NOT NULL)", [now])).rowCount ?? 0);
}
