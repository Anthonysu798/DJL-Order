// "Did my order go through?" asked before paying (specs/06 §5.10, EC-240). There is no order yet, only a checkout for
// the caller's own cart: the answer is "not placed, waiting for payment", never "order not found".
import type { OrderStatusOutput } from "@maple/contracts";
import type { ClientBase } from "pg";
import { itemsSummary } from "./customerOrderRows.ts";

interface UnpaidRow {
  status: string; expires_at: Date; livemode: boolean; store_name: string; store_timezone: string;
  fulfillment_type: "PICKUP" | "DELIVERY"; total_cents: number; items: { name: string; quantity: number }[];
}

/** Null when the cart never got a payment link, or isn't the caller's (row-level security hides it). */
export async function unpaidCheckout(tx: ClientBase, cartId: string, now: Date, webOrigin: string): Promise<OrderStatusOutput | null> {
  const { rows } = await tx.query<UnpaidRow>(
    `SELECT c.status, c.expires_at, c.livemode, COALESCE(s.name, 'Restaurant') AS store_name, COALESCE(s.timezone, 'America/Toronto') AS store_timezone,
            q.fulfillment_type, q.total_cents::int AS total_cents,
            (SELECT jsonb_agg(jsonb_build_object('name', l->>'name', 'quantity', (l->>'qty')::int)) FROM jsonb_array_elements(q.lines) l) AS items
       FROM checkouts c JOIN quotes q ON q.id = c.quote_id LEFT JOIN LATERAL cart_store(c.cart_id) s ON true
      WHERE c.cart_id = $1`, [cartId]);
  const row = rows[0];
  if (!row) return null;
  // Once the card form is open the payment may be on its way, whatever the clock says.
  const over = row.status !== "AWAITING_PAYMENT" && row.status !== "COMPLETED" && (row.status !== "OPEN" || row.expires_at <= now);
  return {
    store_name: row.store_name, store_timezone: row.store_timezone, stage: "AWAITING_PAYMENT", fulfillment: row.fulfillment_type,
    ...(over ? { link_expired: true as const } : {}), charged: "NOT_CHARGED", total_cents: row.total_cents, items_summary: itemsSummary(row.items),
    can_cancel: false, test_order: !row.livemode, support_url: `${webOrigin}/help`,
  };
}
