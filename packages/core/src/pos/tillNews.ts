// News from the till about one of our tickets (02 §10.3, §10.5): what it changes here. "Received" is not a yes, and a yes
// from the till is not the restaurant's yes either, which was given on the tablet before the ticket went out. A till that
// cancels or fails an order never cancels it here: the customer still expects the food, so the restaurant decides.
import type { PosTicketStep } from "@maple/adapters";
import type { PosStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { posMarksReady } from "../merchantOrders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, inSystemTx, type SweepReport } from "../payments/index.ts";
import type { PosDeps } from "./posDeps.ts";
import { isOff, moveTicket, ticketFailed } from "./ticketState.ts";
import { cancelYourself, ticketWithdrawn } from "./withdrawTicket.ts";

interface Row { readonly store_id: string; readonly pos_status: PosStatus; readonly fulfillment_status: string; readonly payment_status: string }
const KITCHEN = new Set(["ACCEPTED", "PREPARING"]);

/** The order is off, so its ticket is being taken back: only what the till says about that matters. */
async function aboutWithdrawal(tx: PoolClient, orderId: string, o: Row, step: PosTicketStep, now: Date): Promise<void> {
  if (step === "CANCELED" || step === "FAILED") await ticketWithdrawn(tx, orderId, now, { at: "TILL" });
  else if (step === "CANCEL_REFUSED") await cancelYourself(tx, { orderId, storeId: o.store_id }, "REFUSED", now);
}

async function apply(tx: PoolClient, orderId: string, o: Row, step: PosTicketStep, now: Date): Promise<void> {
  if (step === "CANCEL_REFUSED") return;
  if (step === "CANCELED" || step === "FAILED") {
    if (KITCHEN.has(o.fulfillment_status) && o.pos_status !== "FAILED" && o.pos_status !== "NOT_REQUIRED") {
      await ticketFailed(tx, { orderId, storeId: o.store_id, from: o.pos_status }, step === "CANCELED" ? "CANCELED_AT_TILL" : "FAILED_AT_TILL", now);
    }
    return;
  }
  let status = o.pos_status;
  if (status === "UNKNOWN" && await moveTicket(tx, orderId, "UNKNOWN", "SUBMITTED", now)) status = "SUBMITTED"; // it did arrive
  if (step === "HELD") {
    if (!(await tx.query("SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'pos.held'", [orderId])).rowCount) await addOrderEvent(tx, { orderId, type: "pos.held", dimension: "POS", now });
    return;
  }
  if (step === "RECEIVED") return;
  if (status === "SUBMITTED") await moveTicket(tx, orderId, "SUBMITTED", "CONFIRMED", now);
  if (step === "READY") await posMarksReady(tx, orderId, now);
}

/** False: our own send isn't written down yet; ask again in a moment. */
export async function ticketNews(deps: Pick<PosDeps, "pool" | "clock">, orderId: string, step: PosTicketStep): Promise<boolean> {
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const o = (await tx.query<Row>("SELECT store_id, pos_status, fulfillment_status, payment_status FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
    if (!o) return true;
    if (isOff(o)) await aboutWithdrawal(tx, orderId, o, step, now);
    else if (o.pos_status === "PENDING") return false;
    else await apply(tx, orderId, o, step, now);
    return true;
  });
}

const QUIET_MINUTES = 5;
/**
 * Deliverect answers "received" and nothing more, and never repeats a message we missed. When no yes came after five minutes
 * the restaurant is asked, once, to look in its till. An order held back for later (`pos.held`) gets until shortly before
 * it is due.
 */
export async function askAboutQuietTickets(deps: PosDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string }>(
    `SELECT o.id FROM orders o JOIN pos_connections c ON c.id = o.pos_connection_id
     WHERE c.provider = 'DELIVERECT' AND o.placed_at > $1::timestamptz - interval '1 day' AND o.pos_status = 'SUBMITTED' AND o.fulfillment_status IN ('ACCEPTED','PREPARING')
       AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'pos.submitted' AND e.occurred_at < $1::timestamptz - make_interval(mins => ${QUIET_MINUTES}))
       AND (o.promised_ready_at < $1::timestamptz + interval '10 minutes' OR NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'pos.held'))
       AND NOT EXISTS (SELECT 1 FROM outbox b WHERE b.effect_key = 'pos-quiet:' || o.id::text) LIMIT 50`, [now]);
  for (const r of rows) {
    await inSystemTx(deps.pool, (tx) => enqueueEffect(tx, { topic: "merchant.notify", aggregateId: r.id, effectKey: `pos-quiet:${r.id}`, availableAt: now, payload: { order_id: r.id, template: "pos.ticket_unknown", channel: "SMS" } }));
  }
  return { checked: rows.length, changed: rows.length, failed: 0 };
}
