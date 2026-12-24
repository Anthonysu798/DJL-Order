// Sums for one store and one stretch of time, by the time an order was placed (08 §3, §8). Every figure on Today, in
// Finance and in the monthly statement comes from the same rules, so they always agree.
import type { ClientBase } from "pg";

/** Test orders count only where every order is a test order (never in production). */
export interface FiguresScope { readonly storeId: string; readonly from: Date; readonly to: Date; readonly testOrders: boolean }

export interface Totals {
  /** Paid orders: money was taken, so missed and rejected ones are left out. */
  readonly paidOrders: number;
  readonly orders: number; readonly accepted: number; readonly decided: number; readonly acceptSeconds: number | null;
  readonly food: bigint; readonly tax: bigint; readonly serviceFee: bigint; readonly deliveryFee: bigint; readonly tip: bigint;
  readonly captured: bigint; readonly refunded: bigint; readonly refundedOrders: number; readonly fee: bigint; readonly feeReturned: bigint; readonly credit: bigint;
}

export const IN_SCOPE = "o.store_id = $1 AND o.placed_at >= $2 AND o.placed_at < $3 AND (o.livemode OR $4)";
export const scopeParams = (s: FiguresScope) => [s.storeId, s.from, s.to, s.testOrders] as const;
/** Fee refunds that reached the restaurant: only refunds that went through count. */
export const FEE_RETURNED = "COALESCE((SELECT sum(r.refund_application_fee_cents) FROM refunds r WHERE r.payment_id = p.id AND r.status = 'SUCCEEDED'), 0)";

const PAID = "p.amount_captured_cents > 0";
type Row = Record<"orders" | "paid_orders" | "accepted" | "decided" | "food" | "tax" | "service_fee" | "delivery_fee" | "tip" | "captured" | "refunded" | "refunded_orders" | "fee" | "fee_returned" | "credit", string> & { accept_seconds: string | null };

export async function readTotals(tx: ClientBase, scope: FiguresScope): Promise<Totals> {
  const sum = (column: string) => `COALESCE(sum(${column}) FILTER (WHERE ${PAID}), 0)`;
  const { rows } = await tx.query<Row>(
    `SELECT count(*) AS orders, count(*) FILTER (WHERE ${PAID}) AS paid_orders, count(o.accepted_at) AS accepted,
       count(*) FILTER (WHERE o.accepted_at IS NOT NULL OR o.fulfillment_status IN ('REJECTED','EXPIRED')) AS decided,
       round(avg(extract(epoch FROM o.accepted_at - o.placed_at))) AS accept_seconds,
       ${sum("o.subtotal_cents - o.discount_cents")} AS food, ${sum("o.tax_cents")} AS tax, ${sum("o.service_fee_cents")} AS service_fee,
       ${sum("o.delivery_fee_cents")} AS delivery_fee, ${sum("o.tip_cents")} AS tip, ${sum("p.amount_captured_cents")} AS captured,
       ${sum("p.amount_refunded_cents")} AS refunded, count(*) FILTER (WHERE p.amount_refunded_cents > 0) AS refunded_orders,
       ${sum("p.application_fee_cents")} AS fee, ${sum(FEE_RETURNED)} AS fee_returned, ${sum("o.credit_cents")} AS credit
     FROM orders o LEFT JOIN payments p ON p.order_id = o.id WHERE ${IN_SCOPE}`, [...scopeParams(scope)]);
  const r = rows[0];
  if (!r) throw new Error("no totals row");
  return {
    orders: Number(r.orders), paidOrders: Number(r.paid_orders), accepted: Number(r.accepted), decided: Number(r.decided), acceptSeconds: r.accept_seconds === null ? null : Math.max(0, Number(r.accept_seconds)),
    food: BigInt(r.food), tax: BigInt(r.tax), serviceFee: BigInt(r.service_fee), deliveryFee: BigInt(r.delivery_fee), tip: BigInt(r.tip),
    captured: BigInt(r.captured), refunded: BigInt(r.refunded), refundedOrders: Number(r.refunded_orders), fee: BigInt(r.fee), feeReturned: BigInt(r.fee_returned), credit: BigInt(r.credit),
  };
}

/** What reaches the restaurant's Stripe balance, before Stripe's own card fee (we don't see that one). */
export const netOf = (t: Totals): bigint => t.captured - t.refunded - t.fee + t.feeReturned;
