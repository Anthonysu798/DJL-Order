// "Book anyway" on the board (M11 §4.6): the courier's price rose by more than $1.00 and the restaurant, which pays the
// courier company itself, says yes to the rise it saw. Needs a MANAGER: it is the restaurant's money. The worker asks for a
// price again and books up to that rise; if it went up once more, the board asks once more. The customer pays nothing extra.
import { AppError, type BoardOrder } from "@maple/contracts";
import type { MerchantActor } from "../access/index.ts";
import { onOrder, orderEvent, readBack, type BoardDeps } from "../merchantOrders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { assertFoodMayLeave } from "../payments/index.ts";
import { externalIdFor } from "./deliveryDeps.ts";

const COOKING: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];
/** Numbers used up by requests that were skipped before a courier was asked (a food-safety stop) leave no delivery row. */
const TRIES = 5;

export interface BookAnyway { readonly orderId: string; readonly expectedVersion: number; readonly priceRiseCents: number }

export async function bookAnyway(deps: BoardDeps, actor: MerchantActor, i: BookAnyway): Promise<BoardOrder> {
  return onOrder(deps, actor, i.orderId, { minimum: "MANAGER", expectedVersion: i.expectedVersion }, async (ctx) => {
    const { tx, order: o, now } = ctx;
    const refuse = (reason: string) => new AppError("INVALID_TRANSITION", "A courier can't be booked for this order now", { reason });
    if (!COOKING.includes(o.fulfillment_status) || o.payment_status !== "CAPTURED") throw refuse("NOT_WAITING");
    await assertFoodMayLeave(tx, o.store_id);
    const { rows } = await tx.query<{ id: string; attempt: number; status: string; rise: string | null; mode: string | null; refund: string; chosen: boolean }>(
      `SELECT d.id, d.attempt, d.status, d.price_rise_cents::text AS rise, o.delivery_mode AS mode, o.refund_status AS refund, order_outcome_chosen(o.id) AS chosen
       FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.order_id = $1 ORDER BY d.attempt DESC LIMIT 1`, [o.id]);
    const last = rows[0];
    if (last?.chosen) throw refuse("CUSTOMER_CHOSE");
    if (last?.refund === "FULL") throw refuse("REFUNDED");
    // The question is answered once, and only about the price that was on the screen.
    if (!last || last.status !== "FAILED" || last.mode !== "PLATFORM_COURIER_API" || last.rise !== String(i.priceRiseCents)) throw refuse("NO_QUESTION");
    await tx.query("UPDATE deliveries SET price_rise_cents = NULL, version = version + 1 WHERE id = $1", [last.id]);
    let attempt = last.attempt + 1;
    const ask = () => enqueueEffect(tx, {
      topic: "delivery.create", aggregateId: o.id, effectKey: externalIdFor(o.id, attempt), availableAt: now,
      payload: { order_id: o.id, attempt, agreed_cents: i.priceRiseCents },
    });
    while (!await ask()) if (++attempt > last.attempt + TRIES) throw refuse("NO_QUESTION");
    await orderEvent(ctx, { type: "delivery.price_agreed", dimension: "NOTE", data: { attempt, price_rise_cents: i.priceRiseCents } });
    await tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [o.id]);
    return readBack(ctx);
  });
}
