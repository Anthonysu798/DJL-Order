// Timed pauses end by themselves (08 §5): the store goes back to LIVE once `paused_until` has passed. Search already
// looks past an ended pause; this brings the dashboard, the menu page and the pause rules (which look at the status)
// in line. Pauses without an end, and those DJL Order, Stripe or the till made, wait for whoever fixes the cause.
import { transitionStore } from "@maple/domain";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";
import { MERCHANT_RESUMABLE } from "./pauseStore.ts";

export async function endPauses(deps: Pick<SystemPaymentsDeps, "pool" | "clock">): Promise<SweepReport> {
  const now = deps.clock.now();
  transitionStore({ from: "PAUSED", to: "LIVE", actor: "SYSTEM" });
  const changed = await inSystemTx(deps.pool, async (tx) => (await tx.query(
    `UPDATE stores SET status = 'LIVE', pause_reason = NULL, paused_until = NULL, version = version + 1
     WHERE status = 'PAUSED' AND paused_until <= $1 AND pause_reason = ANY($2::text[])`, [now, [...MERCHANT_RESUMABLE]])).rowCount ?? 0);
  return { checked: changed, changed, failed: 0 };
}
