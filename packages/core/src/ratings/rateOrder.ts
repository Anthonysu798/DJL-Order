// Stars for a finished order (07 §15). The database decides who may rate which order (0076); here only the limit and the answer.
import { AppError, type OrderRating, type RateOrderBody } from "@maple/contracts";
import { uuidv7, withActor } from "@maple/db";
import type { ClientBase } from "pg";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { hitSharedLimit, type SharedLimit } from "../limits/index.ts";
import { trackingActor, visibleOrder, type TrackingProof } from "../orders/index.ts";

const CHANGES: SharedLimit = { name: "order.rating", max: 10, windowMs: 3_600_000 };

/** What the order's page offers; null while (or once) the order can't be rated. */
export async function readOrderRating(tx: ClientBase, orderId: string): Promise<OrderRating | null> {
  const { rows } = await tx.query<{ delivery: boolean; food_rating: number | null; delivery_rating: number | null }>("SELECT delivery, food_rating, delivery_rating FROM my_order_rating($1)", [orderId]);
  const r = rows[0];
  return r ? { food: r.food_rating, ...(r.delivery ? { delivery: r.delivery_rating } : {}) } : null;
}

export async function readTrackedRating(deps: CommerceDeps, orderId: string, proof: TrackingProof): Promise<OrderRating | null> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    await visibleOrder(tx, actor, lookup, deps.clock.now()); // a guest's link ends after a day here too (06 §4, RT-022)
    return readOrderRating(tx, orderId);
  });
}

export async function rateTrackedOrder(deps: CommerceDeps, orderId: string, proof: TrackingProof, body: RateOrderBody): Promise<OrderRating> {
  // First whether it is theirs: nobody may use up the tries of somebody else's order.
  if (!(await readTrackedRating(deps, orderId, proof))) throw new AppError("NOT_FOUND", "This order can't be rated");
  const { actor } = trackingActor(deps, orderId, proof);
  const retry = await hitSharedLimit({ pool: deps.pool }, CHANGES, orderId);
  if (retry !== null) throw new AppError("RATE_LIMITED", "Too many changes. Try again later.", { retry_after_s: retry });
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const { rows } = await tx.query<{ ok: boolean }>("SELECT rate_my_order($1, $2, $3::smallint, $4::smallint) AS ok", [uuidv7(deps.clock.now().getTime()), orderId, body.food, body.delivery ?? null]);
    const saved = rows[0]?.ok ? await readOrderRating(tx, orderId) : null;
    if (!saved) throw new AppError("NOT_FOUND", "This order can't be rated");
    return saved;
  });
}
