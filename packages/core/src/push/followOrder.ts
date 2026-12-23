// Order updates on this phone or computer (07 §7, EC-234 to EC-237). The browser's address at its push service is kept
// for one order only and thrown away a day after the order ends. The proof is the same as for the tracking page.
import { AppError, isPushServiceUrl, type PushSubscribeBody } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { Pool } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { trackingActor, visibleOrder, type TrackingProof } from "../orders/index.ts";
import { encryptBytes } from "../pii/index.ts";

export const PUSH_SWITCH = "notify.web_push";
/** A phone, a computer and whoever shares the meal. The oldest makes room for a sixth. */
export const MAX_FOLLOWERS = 5;
const FOLLOW_LIMIT: SharedLimit = { name: "order.push", max: 20, windowMs: 60 * 60_000 };
const ENDED = new Set(["COMPLETED", "CANCELED", "REJECTED", "EXPIRED"]);

export const pushSwitchedOn = (pool: Pool): Promise<boolean> => withActor(pool, { kind: "anonymous" }, (tx) => capabilityEnabled(tx, PUSH_SWITCH));

export async function followOrder(deps: CommerceDeps, orderId: string, proof: TrackingProof, sub: PushSubscribeBody): Promise<void> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  const now = deps.clock.now();
  const order = await withActor(deps.pool, customerDbContext(actor), (tx) => visibleOrder(tx, actor, lookup, now));
  const retry = await hitSharedLimit({ pool: deps.pool }, FOLLOW_LIMIT, order.id); // after RLS proved the order
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many changes. Try again later.", { retry_after_s: retry });
  if (!isPushServiceUrl(sub.endpoint)) throw new AppError("VALIDATION_FAILED", "This browser's push service is not supported", { reason: "PUSH_SERVICE_UNKNOWN" });
  await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    if (!(await capabilityEnabled(tx, PUSH_SWITCH))) throw new AppError("CHANNEL_PAUSED", "Order updates are switched off right now.");
    const o = await visibleOrder(tx, actor, lookup, now, true); // locked: two devices can't both take the last place
    if (ENDED.has(o.fulfillment_status)) throw new AppError("INVALID_TRANSITION", "This order has ended");
    await tx.query(
      `INSERT INTO push_subscriptions (id, order_id, endpoint, p256dh, auth_secret_enc, created_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (order_id, endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth_secret_enc = EXCLUDED.auth_secret_enc, created_at = EXCLUDED.created_at`,
      [uuidv7(now.getTime()), o.id, sub.endpoint, sub.keys.p256dh, encryptBytes(deps.piiKey, Buffer.from(sub.keys.auth, "base64url")), now]);
    await tx.query("DELETE FROM push_subscriptions WHERE order_id = $1 AND id NOT IN (SELECT id FROM push_subscriptions WHERE order_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2)", [o.id, MAX_FOLLOWERS]);
  });
}

/** Works with the switch off and after the order ended: stopping is always possible. Says nothing about what was there. */
export async function unfollowOrder(deps: CommerceDeps, orderId: string, proof: TrackingProof, endpoint: string): Promise<void> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  await withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const o = await visibleOrder(tx, actor, lookup, deps.clock.now());
    await tx.query("DELETE FROM push_subscriptions WHERE order_id = $1 AND endpoint = $2", [o.id, endpoint]);
  });
}

/** Worker: addresses of orders that ended a day ago, and any older than a week whatever happened to the order. */
export async function sweepFollowers(deps: Pick<CommerceDeps, "pool" | "clock">): Promise<number> {
  const now = deps.clock.now();
  return (await deps.pool.query(
    `DELETE FROM push_subscriptions p USING orders o WHERE o.id = p.order_id AND (p.created_at < $1::timestamptz - interval '7 days'
       OR (o.fulfillment_status = ANY ($2) AND GREATEST(o.placed_at, o.completed_at, o.canceled_at) < $1::timestamptz - interval '24 hours'))`, [now, [...ENDED]])).rowCount ?? 0;
}
