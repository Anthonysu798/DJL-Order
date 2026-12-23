// The record a restaurant prints for the bank (04 §8): the receipt, what happened and when, and how the food was handed
// over. Read from what was saved at the time; nothing is worked out again. The customer's address, phone and email stay
// out, and so do the codes themselves.
import { AppError, type DisputeRecord, type RecordStep } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { receiptOf, type ReceiptOrder, type Seller } from "../orders/index.ts";
import { disputesOf, type DisputesDeps } from "./listDisputes.ts";

const STEP: Readonly<Record<string, RecordStep>> = {
  "order.placed": "PLACED", "order.accepted": "ACCEPTED", "payment.captured": "CHARGED", "order.ready": "READY", "order.picked_up": "PICKED_UP",
  "order.handover_override": "HANDED_OVER", "order.out_for_delivery": "ON_THE_WAY", "order.delivered": "DELIVERED", "order.canceled": "CANCELED",
  "refund.succeeded": "REFUNDED", "order.completed": "CLOSED",
};

type OrderRow = ReceiptOrder & Seller & { readonly customer_name: string };

async function orderOf(tx: PoolClient, storeId: string, orderId: string): Promise<OrderRow> {
  const { rows } = await tx.query<OrderRow>(
    `SELECT o.id, o.short_code, o.placed_at, s.timezone AS store_timezone, o.fulfillment_type, o.payment_status, o.refund_status, o.livemode, o.customer_name_for_pickup AS customer_name,
            m.legal_name, m.gst_hst_number, m.qst_number, s.name AS store_name, s.address_line1 AS address, s.city, s.province, s.postal_code
       FROM orders o JOIN stores s ON s.id = o.store_id JOIN merchants m ON m.id = o.merchant_id WHERE o.id = $1 AND o.store_id = $2`, [orderId, storeId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Dispute not found");
  return rows[0];
}

async function stepsOf(tx: PoolClient, orderId: string): Promise<DisputeRecord["steps"]> {
  const { rows } = await tx.query<{ type: string; at: Date; with_code: boolean }>(
    `SELECT e.type, e.occurred_at AS at, EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = e.order_id AND d.status = 'DELIVERED' AND d.proof ->> 'verified' = 'true') AS with_code
       FROM order_events e WHERE e.order_id = $1 AND e.type = ANY ($2::text[]) ORDER BY e.occurred_at, e.id LIMIT 100`, [orderId, Object.keys(STEP)]);
  return rows.flatMap((r) => {
    const step = STEP[r.type];
    return step ? [{ step: step === "DELIVERED" && r.with_code ? "DELIVERED_CODE" : step, at: r.at.toISOString() }] : [];
  });
}

export async function readDisputeRecord(deps: DisputesDeps, actor: MerchantActor, storeId: string, orderId: string): Promise<DisputeRecord> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const [dispute] = await disputesOf(tx, storeId, orderId);
    if (!dispute) throw new AppError("NOT_FOUND", "Dispute not found");
    const o = await orderOf(tx, storeId, orderId);
    const sent = await tx.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM notifications WHERE order_id = $1 AND recipient_kind = 'CUSTOMER' AND channel IN ('EMAIL','SMS') AND status IN ('SENT','DELIVERED')", [orderId]);
    return { dispute, receipt: await receiptOf(tx, o, o), customer_name: o.customer_name, updates_sent: sent.rows[0]?.n ?? 0, steps: await stepsOf(tx, orderId) };
  });
}
