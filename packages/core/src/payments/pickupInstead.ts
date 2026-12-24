// order.pickup_instead {order_id}: no courier was found and the customer collects the order (05 §6.1). In one transaction it
// becomes a pickup order with a code, the staff item closes, and what was paid for the delivery is refunded: the fee, its
// tax and the courier's tip. Where DJL Order collected those amounts for the courier they come out of its own fee; on the
// restaurant's own courier account the restaurant kept them, so it gives them back (createRefund.ts).
import { feeTaxes, taxRulesOf, type Province } from "@maple/domain";
import type { PoolClient } from "pg";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { createRefund, inCash, leftToRefund, lockLedger, type RefundWant } from "./createRefund.ts";
import { newPickupCode } from "./orderCodes.ts";
import { addOrderEvent, inSystemTx, type SystemPaymentsDeps } from "./systemDeps.ts";

interface Row { fulfillment_type: string; fulfillment_status: string; province: Province; tax_rules: string; courier: boolean }

async function closeItem(tx: PoolClient, orderId: string, now: Date): Promise<void> {
  await tx.query(
    `UPDATE order_exceptions SET status = 'RESOLVED', resolution_code = 'PICKUP_INSTEAD', resolved_at = $2, resolved_by_kind = 'SYSTEM', version = version + 1
     WHERE order_id = $1 AND type = 'DELIVERY_NO_COURIER' AND status <> 'RESOLVED'`, [orderId, now]);
}

export async function pickupInstead(deps: SystemPaymentsDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const now = deps.clock.now();
  return inSystemTx<Outcome>(deps.pool, async (tx) => {
    const o = (await tx.query<Row>(
      `SELECT o.fulfillment_type, o.fulfillment_status, s.province, q.body->>'tax_rules_version' AS tax_rules,
         EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.status NOT IN ('CANCELED','FAILED','RETURNED')) AS courier
       FROM orders o JOIN stores s ON s.id = o.store_id JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1 FOR UPDATE OF o`, [orderId])).rows[0];
    const l = o ? await lockLedger(tx, orderId) : null;
    if (!o || !l) return { kind: "DEAD", error: "order or payment missing" };
    // Canceled, already changed, or somebody is carrying it after all: nothing to do, and nothing to refund.
    if (o.fulfillment_type !== "DELIVERY" || o.courier || !["ACCEPTED", "PREPARING", "READY"].includes(o.fulfillment_status)) return { kind: "DONE" };
    await tx.query(
      `UPDATE orders SET fulfillment_type = 'PICKUP', pickup_code = COALESCE(pickup_code, $2), promised_dropoff_at = NULL, version = version + 1,
         exception_status = CASE WHEN EXISTS (SELECT 1 FROM order_exceptions x WHERE x.order_id = $1 AND x.status <> 'RESOLVED' AND x.type <> 'DELIVERY_NO_COURIER')
           THEN exception_status ELSE 'CLEAR' END WHERE id = $1`, [orderId, newPickupCode()]);
    await closeItem(tx, orderId, now);
    await addOrderEvent(tx, { orderId, type: "order.pickup_instead", dimension: "NOTE", now });
    const feeCents = BigInt(l.delivery_fee_cents);
    const tipCents = BigInt(l.tip_cents);
    const taxCents = feeTaxes({ province: o.province, rules: taxRulesOf(o.tax_rules), serviceFeeCents: 0n, deliveryFeeCents: feeCents }).delivery;
    const left = leftToRefund(l);
    const back = inCash(l, { foodCents: 0n, serviceFeeCents: 0n, deliveryFeeCents: feeCents, taxCents, tipCents });
    const paid = back.deliveryFeeCents + back.taxCents + back.tipCents;
    if (l.status === "CAPTURED" && !l.disputed && paid > 0n && left > 0n) {
      const want: RefundWant = paid <= left ? { delivery: { feeCents, taxCents, tipCents } } : { amountCents: left };
      await createRefund(tx, now, { orderId, want, reason: "NOT_DELIVERED", responsibility: "COURIER", requestedBy: { kind: "SYSTEM", id: null } }, () => "NOW");
    }
    return { kind: "DONE" };
  });
}
