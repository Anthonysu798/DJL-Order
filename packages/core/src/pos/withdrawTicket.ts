// pos.cancel {order_id} (02 §10.9): an order was canceled, or its payment failed, after its ticket went to the till, so the
// kitchen must stop. One effect per order and cause. The ticket is found by our own effect key and checked before anything
// is canceled, so another order's ticket is never touched. No answer → looked at again, about two minutes in all. When the
// till can't take it back (already made, not supported, no yes), people must: a case for staff, a text to the restaurant
// and a line on its tablet, "Cancel it in your POS too" (`pos.cancel_yourself`).
// Orders reach this through a sweep over their state, not a call in each of the ways an order can end: it also catches a
// ticket that was still on its way to the till when the order was canceled.
import type { PosAdapter, PosConnectionRef } from "@maple/adapters";
import type { PosStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { addOrderEvent, inSystemTx, openException, type SweepReport } from "../payments/index.ts";
import { posError, type PosDeps } from "./posDeps.ts";
import { isOff, ticketKey, TILL_COLUMNS, type TillRow } from "./ticketState.ts";

/** The outbox gives up after 8; by then somebody must have been told. */
const LAST_TRY = 8;
/** "Not there" right after a timeout may only mean the till is slow to show it. */
const SURE_AFTER = 4;

const SETTLED = "('pos.withdrawn', 'pos.cancel_yourself')";
/** A ticket the till has, or may have. FAILED counts when we never learned whether it arrived. */
const MAY_BE_THERE = `(o.pos_status IN ('SUBMITTED','CONFIRMED','UNKNOWN')
  OR (o.pos_status = 'PENDING' AND EXISTS (SELECT 1 FROM outbox b WHERE b.effect_key = 'pos:' || o.id::text AND b.status IN ('UNKNOWN','DEAD')))
  OR (o.pos_status = 'FAILED' AND EXISTS (SELECT 1 FROM order_events u WHERE u.order_id = o.id AND u.type = 'pos.unknown') AND NOT EXISTS (SELECT 1 FROM order_events u WHERE u.order_id = o.id AND u.type = 'pos.submitted')))`;

export async function queueWithdrawals(deps: PosDeps): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string; key: string }>(
    `SELECT id, key FROM (
       SELECT o.id, 'pos-cancel:' || o.id::text || CASE WHEN o.fulfillment_status = 'CANCELED' THEN '' ELSE ':payment' END AS key
       FROM orders o WHERE o.pos_connection_id IS NOT NULL AND o.placed_at > $1::timestamptz - interval '2 days'
         AND (o.fulfillment_status = 'CANCELED' OR (o.payment_status IN ('CAPTURE_FAILED','VOIDED') AND o.fulfillment_status IN ('ACCEPTED','PREPARING','READY')))
         AND ${MAY_BE_THERE}
         AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type IN ${SETTLED})) t
     WHERE NOT EXISTS (SELECT 1 FROM outbox b WHERE b.effect_key = t.key) LIMIT 50`, [now]);
  for (const r of rows) {
    await inSystemTx(deps.pool, (tx) => enqueueEffect(tx, { topic: "pos.cancel", aggregateId: r.id, effectKey: r.key, payload: { order_id: r.id }, availableAt: now }));
  }
  return { checked: rows.length, changed: rows.length + await pickUpLost(deps, now), failed: 0 };
}

/** A worker that died in the middle: the handler looks before it acts, so it runs again; after the last try people are told. */
async function pickUpLost(deps: PosDeps, now: Date): Promise<number> {
  const again = await deps.pool.query("UPDATE outbox SET status = 'PENDING', available_at = $1 WHERE topic = 'pos.cancel' AND status = 'UNKNOWN' AND attempts < $2", [now, LAST_TRY]);
  const { rows } = await deps.pool.query<{ id: string; store_id: string }>(
    `SELECT o.id, o.store_id FROM outbox b JOIN orders o ON o.id = b.aggregate_id WHERE b.topic = 'pos.cancel' AND b.status IN ('UNKNOWN','DEAD') AND b.created_at > $1::timestamptz - interval '2 days'
       AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type IN ${SETTLED}) AND b.attempts >= $2 LIMIT 50`, [now, LAST_TRY]);
  for (const r of rows) await inSystemTx(deps.pool, (tx) => cancelYourself(tx, { orderId: r.id, storeId: r.store_id }, "NO_ANSWER", now));
  return (again.rowCount ?? 0) + rows.length;
}

interface Row extends TillRow {
  readonly store_id: string; readonly short_code: string; readonly fulfillment_status: string; readonly payment_status: string; readonly pos_status: PosStatus;
  readonly external_id: string | null; readonly settled: boolean; readonly asked: boolean;
}

const note = (tx: PoolClient, orderId: string, type: string, now: Date, data: Record<string, unknown> = {}) => addOrderEvent(tx, { orderId, type, dimension: "POS", now, data });

export async function ticketWithdrawn(tx: PoolClient, orderId: string, now: Date, data: Record<string, unknown> = {}): Promise<void> {
  if ((await tx.query("SELECT 1 FROM order_events WHERE order_id = $1 AND type = 'pos.withdrawn'", [orderId])).rowCount) return;
  await note(tx, orderId, "pos.withdrawn", now, data);
}

/** Once per order, whoever finds out first. */
export async function cancelYourself(tx: PoolClient, o: { readonly orderId: string; readonly storeId: string }, reason: string, now: Date): Promise<void> {
  await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [o.orderId]);
  if ((await tx.query(`SELECT 1 FROM order_events WHERE order_id = $1 AND type IN ${SETTLED}`, [o.orderId])).rowCount) return;
  await note(tx, o.orderId, "pos.cancel_yourself", now, { reason });
  const details = { reason: "NOT_CANCELED_AT_TILL", why: reason };
  await openException(tx, { orderId: o.orderId, storeId: o.storeId, type: "POS_FAILED", severity: "P1", slaMinutes: 10, details, now });
  // One open case per order and kind: an older one now says what matters.
  await tx.query("UPDATE order_exceptions SET details = details || $2::jsonb, version = version + 1 WHERE order_id = $1 AND type = 'POS_FAILED' AND status <> 'RESOLVED' AND details->>'reason' <> 'NOT_CANCELED_AT_TILL'", [o.orderId, JSON.stringify(details)]);
  await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: o.orderId, effectKey: `pos-cancel-yourself:${o.orderId}`, availableAt: now, payload: { order_id: o.orderId, template: "pos.cancel_yourself", channel: "SMS" } });
}

interface Attempt { readonly deps: PosDeps; readonly row: OutboxRow; readonly orderId: string; readonly o: Row; readonly adapter: PosAdapter; readonly conn: PosConnectionRef }
type Found = { readonly externalId: string } | "GONE" | "NOT_YET" | "TOO_LATE" | "NOT_OURS";

/** The ticket as the till has it now. A till that can't be asked knows the order by our own id, which only this order has. */
async function find(a: Attempt): Promise<Found> {
  const can = a.adapter.capabilities();
  if (!can.has("LOOKUP_ORDER")) return { externalId: a.o.external_id ?? a.orderId };
  const id = a.o.external_id ?? (await a.adapter.lookupOrder(a.conn, ticketKey(a.orderId)))?.externalOrderId;
  if (!id) return a.row.attempts >= SURE_AFTER ? "GONE" : "NOT_YET";
  const t = await a.adapter.readOrder(a.conn, id);
  if (!t) return "GONE";
  if (t.effectKey !== ticketKey(a.orderId)) return "NOT_OURS";
  if (t.state === "CANCELED" || t.fulfillmentState === "CANCELED" || t.fulfillmentState === "FAILED") return "GONE";
  return t.state === "COMPLETED" || t.fulfillmentState === "COMPLETED" ? "TOO_LATE" : { externalId: id };
}

async function takeBack(a: Attempt): Promise<Outcome> {
  const { deps, orderId, o } = a;
  const now = deps.clock.now();
  const tell = async (reason: string): Promise<Outcome> => { await inSystemTx(deps.pool, (tx) => cancelYourself(tx, { orderId, storeId: o.store_id }, reason, now)); return { kind: "DONE" }; };
  const wait = (error: string, reason: string): Promise<Outcome> | Outcome => (a.row.attempts >= LAST_TRY ? tell(reason) : { kind: "RETRY", error });
  if (!a.adapter.capabilities().has("CANCEL_ORDER")) return tell("NOT_SUPPORTED");
  if (o.asked) return wait("asked; no yes from the till yet", "NO_ANSWER"); // its yes arrives as an event (tillNews.ts)
  try {
    const found = await find(a);
    if (found === "NOT_YET") return wait("not at the till yet; will look again", "NO_ANSWER");
    if (found === "TOO_LATE" || found === "NOT_OURS") { if (found === "NOT_OURS") deps.logger.error("pos.ticket_not_ours", { order_id: orderId }); return tell(found); }
    const answer = found === "GONE" ? { confirmed: true } : await a.adapter.cancelOrder(a.conn, { externalOrderId: found.externalId, shortCode: o.short_code });
    await inSystemTx(deps.pool, (tx) => (answer.confirmed ? ticketWithdrawn(tx, orderId, now, { at: found === "GONE" ? "NOT_THERE" : "TILL" }) : note(tx, orderId, "pos.cancel_asked", now)));
    return answer.confirmed ? { kind: "DONE" } : { kind: "RETRY", error: "asked; no yes from the till yet" };
  } catch (thrown) {
    const e = posError(thrown);
    if (!e) throw thrown;
    deps.logger.warn("pos.cancel_failed", { kind: e.kind, unknown: e.outcomeUnknown, codes: e.codes.join(",") });
    return e.outcomeUnknown || e.retryable ? wait(e.kind, "NO_ANSWER") : tell(e.kind === "REJECTED" ? "REFUSED" : e.kind);
  }
}

export async function withdrawTicket(deps: PosDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const o = (await deps.pool.query<Row>(
    `SELECT o.store_id, o.short_code, o.fulfillment_status, o.payment_status, o.pos_status, ${TILL_COLUMNS},
       (SELECT e.data->>'external_order_id' FROM order_events e WHERE e.order_id = o.id AND e.type = 'pos.submitted' ORDER BY e.id LIMIT 1) AS external_id,
       EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type IN ${SETTLED}) AS settled,
       EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.type = 'pos.cancel_asked') AS asked
     FROM orders o JOIN pos_connections c ON c.id = o.pos_connection_id AND c.store_id = o.store_id WHERE o.id = $1`, [orderId])).rows[0];
  if (!o) return { kind: "DEAD", error: "order has no POS connection" };
  if (o.settled || !isOff(o)) return { kind: "DONE" }; // taken back already, or the payment went through after all
  const adapter = deps.posAdapter(o.provider);
  const token = adapter && o.conn_status !== "REVOKED"
    ? await deps.posToken(o.secret_ref, o.provider, o.store_id).catch(() => { deps.logger.error("pos.keys_unreadable", { connection_id: o.conn_id }); return null; }) : null;
  if (!adapter || token === null) {
    await inSystemTx(deps.pool, (tx) => cancelYourself(tx, { orderId, storeId: o.store_id }, "NOT_CONNECTED", deps.clock.now()));
    return { kind: "DONE" };
  }
  return takeBack({ deps, row, orderId, o, adapter, conn: { id: o.conn_id, provider: o.provider, externalMerchantId: o.ext_merchant, externalLocationId: o.ext_location, accessToken: token } });
}
