// What must be true before a courier is asked (05 §4.1, §4.4, §4.7), decided under the order row lock. The attempt row is
// written as UNKNOWN here, before any provider call, so a crash leaves a row that says "may exist". `aboutToSend` looks
// once more right before the booking goes out: asking for a price took seconds in which the order can be canceled, the
// kitchen stopped (EC-243) or the restaurant's courier account disconnected (EC-260).
import type { DeliveryAdapter, DeliveryCreateRequest } from "@maple/adapters";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { chooseCourier, openCourier } from "../couriers/index.ts";
import { addOrderEvent, openException, safetyStopped } from "../payments/index.ts";
import { externalIdFor, lockAttemptOf, type DeliveryDeps, type DeliveryRow } from "./deliveryDeps.ts";
import { loadDispatchPricing, loadOrderCourier, type DispatchPricing, type OrderCourier } from "./dispatchPrice.ts";
import { loadDispatchRequest } from "./dispatchRequest.ts";

export interface DispatchTask { readonly orderId: string; readonly attempt: number; readonly agreedCents: bigint }
export type Prepared =
  | { readonly skip: string }
  | { readonly dead: string }
  | { readonly row: DeliveryRow; readonly adapter: DeliveryAdapter | null; readonly req: DeliveryCreateRequest; readonly lookup: boolean; readonly stopped: boolean; readonly pricing: DispatchPricing };

interface OrderRow { store_id: string; fulfillment_type: string; delivery_mode: string | null; payment_status: string; refund_status: string; fulfillment_status: string; tip_cents: string }
const COOKING: readonly string[] = ["ACCEPTED", "PREPARING", "READY"];

const lockOrder = async (tx: PoolClient, orderId: string): Promise<OrderRow | null> => (await tx.query<OrderRow>(
  "SELECT store_id, fulfillment_type, delivery_mode, payment_status, refund_status, fulfillment_status, tip_cents::text FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0] ?? null;

function notDue(o: OrderRow): string | null {
  if (o.fulfillment_type !== "DELIVERY" || o.delivery_mode !== "PLATFORM_COURIER_API") return "not a courier order";
  if (o.payment_status !== "CAPTURED") return "payment not captured"; // DLV: never a courier before capture
  if (o.refund_status === "FULL") return "fully refunded"; // nobody paid for this trip any more (EC-243)
  return COOKING.includes(o.fulfillment_status) ? null : `order is ${o.fulfillment_status}`;
}

export const stopException = (tx: PoolClient, orderId: string, storeId: string, attempt: number, now: Date) => openException(tx, {
  orderId, storeId, type: "SAFETY_STOP", severity: "P1", slaMinutes: 10, details: { reason: "courier_not_booked", attempt, fulfillment: "DELIVERY" }, now,
});
export const noCourier = (tx: PoolClient, orderId: string, storeId: string, details: Record<string, unknown>, now: Date) =>
  openException(tx, { orderId, storeId, type: "DELIVERY_NO_COURIER", severity: "P1", slaMinutes: 10, details, now });

interface Booking { readonly adapter: DeliveryAdapter; readonly accountId: string | null }

/** An order priced on the restaurant's account is never booked on DJL Order's, or the other way round: the fee and the tip
 *  are where the order put them. */
async function bookingFor(tx: PoolClient, deps: DeliveryDeps, storeId: string, order: OrderCourier): Promise<Booking | null> {
  if (order.billedTo === "PLATFORM") return deps.delivery && { adapter: deps.delivery, accountId: null };
  const open = async (accountId: string) => {
    const adapter = await openCourier(tx, deps.access ?? null, { accountId, storeId, use: "BOOK" });
    return adapter && { adapter, accountId };
  };
  const quoted = order.accountId ? await open(order.accountId) : null;
  if (quoted) return quoted;
  const place = (await tx.query<{ province: string; city: string }>("SELECT province, city FROM stores WHERE id = $1", [storeId])).rows[0];
  const other = place ? await chooseCourier(tx, storeId, place, null) : null;
  return other?.accountId ? open(other.accountId) : null;
}

export async function prepareDispatch(tx: PoolClient, deps: DeliveryDeps, t: DispatchTask): Promise<Prepared> {
  const { orderId, attempt } = t;
  const now = deps.clock.now();
  const o = await lockOrder(tx, orderId);
  if (!o) return { skip: "order not found" };
  const no = notDue(o);
  if (no) return { skip: no };
  const mine = await lockAttemptOf(tx, orderId, attempt);
  if (mine && mine.status !== "UNKNOWN") return { skip: "already dispatched" };
  if (!mine) {
    const active = await tx.query("SELECT 1 FROM deliveries WHERE order_id = $1 AND status NOT IN ('DELIVERED','CANCELED','FAILED','RETURNED')", [orderId]);
    if (active.rowCount) return { skip: "another attempt is active" };
  }
  const order = await loadOrderCourier(tx, orderId);
  // EC-243: food from a stopped kitchen gets no courier. An earlier request that may have worked is still looked up below.
  const stopped = await safetyStopped(tx, o.store_id);
  if (stopped && !mine) {
    await stopException(tx, orderId, o.store_id, attempt, now);
    return { skip: "store is stopped for food safety" };
  }
  const external = externalIdFor(orderId, attempt);
  const req = await loadDispatchRequest(tx, deps.piiKey, orderId, external, now);
  if (!req) {
    await noCourier(tx, orderId, o.store_id, { reason: "missing_dropoff" }, now);
    return { skip: "no drop-off address or phone" };
  }
  const pricingFor = (provider: DeliveryAdapter["provider"], bookOn: string | null) =>
    loadDispatchPricing(tx, order, { storeId: o.store_id, req, provider, bookOn, agreedCents: t.agreedCents, now });
  if (mine) { // looked up on the account it was sent to, whatever became of that account since
    const adapter = mine.courier_account_id ? await openCourier(tx, deps.access ?? null, { accountId: mine.courier_account_id, storeId: o.store_id, use: "TRACK" })
      : deps.delivery?.provider === mine.provider ? deps.delivery : null;
    return { row: mine, adapter, req, lookup: true, stopped, pricing: await pricingFor(mine.provider as DeliveryAdapter["provider"], mine.courier_account_id) };
  }
  const booking = await bookingFor(tx, deps, o.store_id, order);
  if (!booking) {
    if (order.billedTo === "PLATFORM") return { dead: "no delivery provider configured" };
    await noCourier(tx, orderId, o.store_id, { attempt, reason: "account_off" }, now); // EC-260: disconnected after the customer paid
    return { skip: "the restaurant's courier account is not connected" };
  }
  const { adapter, accountId } = booking;
  const pricing = await pricingFor(adapter.provider, accountId);
  const row: DeliveryRow = {
    id: uuidv7(), order_id: orderId, store_id: o.store_id, attempt, status: "UNKNOWN", external_delivery_id: external, provider: adapter.provider,
    provider_delivery_id: null, requested_at: now, billed_to: order.billedTo, courier_account_id: accountId,
  };
  await tx.query(
    `INSERT INTO deliveries (id, order_id, attempt, provider, external_delivery_id, status, tip_cents, pickup_ready_at, created_at, billed_to, courier_account_id)
     VALUES ($1, $2, $3, $4, $5, 'UNKNOWN', $6, $7, $8, $9, $10)`,
    [row.id, orderId, attempt, row.provider, external, o.tip_cents, req.pickupReadyAt, now, row.billed_to, accountId]);
  await addOrderEvent(tx, { orderId, type: "delivery.requested", dimension: "NOTE", data: { attempt }, now });
  return { row, adapter, req, lookup: false, stopped, pricing };
}

export type SendDecision = "SEND" | "ORDER_ENDED" | "STOPPED" | "ACCOUNT_OFF" | "GONE";

/** Under the locks, right before the booking goes out: may it still? Notes the time, which is what "not there" is judged by, and
 *  the difference somebody pays, so it isn't lost with the answer. */
export async function aboutToSend(tx: PoolClient, d: DeliveryRow, extraCents: bigint, now: Date): Promise<SendDecision> {
  const o = await lockOrder(tx, d.order_id);
  const row = await lockAttemptOf(tx, d.order_id, d.attempt);
  if (!o || !row || row.status !== "UNKNOWN") return "GONE"; // the poller or a cancel settled this attempt meanwhile
  if (notDue(o)) return "ORDER_ENDED";
  if (await safetyStopped(tx, o.store_id)) return "STOPPED";
  if (d.courier_account_id) {
    const live = await tx.query("SELECT 1 FROM courier_accounts WHERE id = $1 AND status = 'ACTIVE' FOR SHARE", [d.courier_account_id]);
    if (!live.rowCount) return "ACCOUNT_OFF";
  }
  const payer = d.billed_to === "RESTAURANT" ? "restaurant_extra_cents" : "platform_absorbed_cents";
  await tx.query(`UPDATE deliveries SET requested_at = $2, ${payer} = $3::bigint, version = version + 1 WHERE id = $1`, [d.id, now, extraCents.toString()]);
  return "SEND";
}
