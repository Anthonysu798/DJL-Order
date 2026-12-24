// The receipt (07 UX-007/008, 04 §3.1): the restaurant is the seller, so its legal name and tax numbers are on it. Every
// amount is what was charged; nothing is priced again. Same proof as tracking: the order's link, or its own account.
import type { OrderReceipt } from "@maple/contracts";
import { AppError } from "@maple/contracts";
import { withActor } from "@maple/db";
import { chargedState, receiptLine, toJsonCents, type QuoteBody, type QuoteTaxRow } from "@maple/domain";
import type { PoolClient } from "pg";
import { customerDbContext, type CommerceDeps } from "../cart/index.ts";
import { paidCardOf } from "./customerOrderRows.ts";
import { visibleOrder } from "./orderStatus.ts";
import { trackingActor, type TrackingProof } from "./trackOrder.ts";

interface Money {
  subtotal: number; discount: number; service: number; delivery: number; tax: number; tip: number; total: number; credit: number;
  changed_tax: QuoteTaxRow[] | null; quote_tax: QuoteBody["tax_breakdown"];
}
interface Line { name: string; quantity: number; removed: number; unit: string; options: readonly { name: string; quantity: number }[] }
export interface Seller {
  legal_name: string; gst_hst_number: string | null; qst_number: string | null; store_name: string;
  address: string; city: string; province: string; postal_code: string;
}
interface Agreed { terms_version: string | null; phone: string | null }

async function moneyOf(tx: PoolClient, orderId: string): Promise<Money> {
  const { rows } = await tx.query<Money>(
    // int4: order amounts are far below 2^31 cents, so the wire number is exact (AGENTS §5)
    `SELECT o.subtotal_cents::int AS subtotal, o.discount_cents::int AS discount, o.service_fee_cents::int AS service, o.delivery_fee_cents::int AS delivery,
            o.tax_cents::int AS tax, o.tip_cents::int AS tip, o.total_cents::int AS total, o.credit_cents AS credit, o.tax_breakdown AS changed_tax, q.body->'tax_breakdown' AS quote_tax
       FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1`, [orderId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Order not found");
  return rows[0];
}

async function linesOf(tx: PoolClient, orderId: string): Promise<OrderReceipt["lines"]> {
  const { rows } = await tx.query<Line>(
    `SELECT i.name, i.quantity, COALESCE(r.quantity, 0)::int AS removed, i.unit_price_cents AS unit, i.options
       FROM order_items i LEFT JOIN order_item_removals r ON r.order_item_id = i.id WHERE i.order_id = $1 ORDER BY i.id`, [orderId]);
  return rows.map((l) => {
    const line = receiptLine({ unitCents: BigInt(l.unit), quantity: l.quantity, removed: l.removed });
    return {
      name: l.name, quantity: line.quantity, removed: l.removed, line_cents: toJsonCents(line.lineCents),
      options: l.options.map((o) => (o.quantity > 1 ? `${o.quantity} × ${o.name}` : o.name)),
    };
  });
}

/** The terms agreed to at Pay, and the seller's phone: for the customer through their checkout, for the restaurant its own store. */
async function agreedOf(tx: PoolClient, orderId: string): Promise<Agreed> {
  const { rows } = await tx.query<Agreed>(
    `SELECT o.terms_version, COALESCE((SELECT c.phone FROM checkout_seller(o.checkout_id) c), (SELECT s.phone_e164 FROM stores s WHERE s.id = o.store_id)) AS phone
       FROM orders o WHERE o.id = $1`, [orderId]);
  return rows[0] ?? { terms_version: null, phone: null };
}

/** What a receipt needs of its order. */
export interface ReceiptOrder {
  readonly id: string; readonly short_code: string; readonly placed_at: Date; readonly store_timezone: string; readonly fulfillment_type: "PICKUP" | "DELIVERY";
  readonly payment_status: Parameters<typeof chargedState>[0]["payment"]; readonly refund_status: Parameters<typeof chargedState>[0]["refund"]; readonly livemode: boolean;
}

/** The receipt of an order the caller may already see; the reader's own database access still applies. */
export async function receiptOf(tx: PoolClient, o: ReceiptOrder, seller: Seller): Promise<OrderReceipt> {
  const money = await moneyOf(tx, o.id);
  const agreed = await agreedOf(tx, o.id);
  const refunds = await tx.query<{ amount: number; at: Date }>(
    "SELECT amount_cents::int AS amount, created_at AS at FROM refunds WHERE order_id = $1 AND status = 'SUCCEEDED' ORDER BY created_at", [o.id]);
  const charged = chargedState({ payment: o.payment_status, refund: o.refund_status });
  const card = charged === "AUTHORIZED_HOLD" || charged === "NOT_CHARGED" ? null : await paidCardOf(tx, o.id);
  return {
    order_id: o.id, short_code: o.short_code, placed_at: o.placed_at.toISOString(), store_timezone: o.store_timezone, fulfillment: o.fulfillment_type,
    seller: {
      store_name: seller.store_name, legal_name: seller.legal_name, gst_hst_number: seller.gst_hst_number, qst_number: seller.qst_number,
      address: `${seller.address}, ${seller.city}, ${seller.province} ${seller.postal_code}`, phone: agreed.phone,
    },
    lines: await linesOf(tx, o.id),
    subtotal_cents: money.subtotal, discount_cents: money.discount, service_fee_cents: money.service,
    delivery_fee_cents: money.delivery, tip_cents: money.tip, ...(money.credit > 0 ? { credit_cents: money.credit } : {}), total_cents: money.total, tax_cents: money.tax,
    taxes: (money.changed_tax ?? money.quote_tax).map((r) => ({ type: r.type, rate_ppm: r.rate_ppm, tax_cents: r.tax_cents })),
    refunds: refunds.rows.map((r) => ({ amount_cents: r.amount, at: r.at.toISOString() })),
    charged, ...(card ? { card } : {}),
    test_order: !o.livemode, terms_version: agreed.terms_version,
  };
}

export async function orderReceipt(deps: CommerceDeps, orderId: string, proof: TrackingProof): Promise<OrderReceipt> {
  const { actor, lookup } = trackingActor(deps, orderId, proof);
  return withActor(deps.pool, customerDbContext(actor), async (tx) => {
    const o = await visibleOrder(tx, actor, lookup, deps.clock.now());
    const seller = (await tx.query<Seller>("SELECT * FROM order_seller($1)", [o.id])).rows[0];
    if (!seller) throw new AppError("NOT_FOUND", "Order not found");
    return receiptOf(tx, o, seller);
  });
}
