// customer.receipt {order_id}: once the card is charged, the customer gets a copy to keep (04 §3.1, LEGAL-004): what was bought, by
// whom it was sold, every tax and fee, and the terms they agreed to, in full. A link alone is not a copy: it stops working.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { receiptOf, trackingToken, type ReceiptOrder, type Seller } from "../orders/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { decryptPii } from "../pii/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

interface Row extends ReceiptOrder, Seller {
  user_id: string; cart_id: string; pickup_name: string; email_enc: Buffer | null; locale: NotificationLocale;
}

export async function sendReceipt(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const { renderReceipt } = deps;
  if (!renderReceipt || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const orderId = String(row.payload["order_id"]);
  const found = await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<Row>(
      `SELECT o.id, o.short_code, o.placed_at, s.timezone AS store_timezone, o.fulfillment_type, o.payment_status, o.refund_status, o.livemode,
              o.user_id, o.cart_id, o.customer_name_for_pickup AS pickup_name, c.contact_email_enc AS email_enc, COALESCE(c.locale, u.locale) AS locale,
              m.legal_name, m.gst_hst_number, m.qst_number, s.name AS store_name, s.address_line1 AS address, s.city, s.province, s.postal_code
         FROM orders o JOIN stores s ON s.id = o.store_id JOIN merchants m ON m.id = o.merchant_id JOIN checkouts c ON c.id = o.checkout_id JOIN users u ON u.id = o.user_id
        WHERE o.id = $1`, [orderId]);
    const o = rows[0];
    return o ? { o, receipt: await receiptOf(tx, o, o) } : null;
  });
  if (!found) return { kind: "DEAD", error: "order not found" };
  const { o, receipt } = found;
  if (!o.email_enc) return { kind: "DONE" }; // erased meanwhile, or ordered with a phone number only
  const text = renderReceipt(o.locale, receipt, {
    name: o.pickup_name.split(" ")[0] ?? "", track_url: `${deps.webOrigin}/o/${orderId}#t=${trackingToken(deps.tokenPepper, orderId, o.cart_id)}`,
  });
  return await sendOne(deps, { key: `${row.effectKey}:EMAIL`, channel: "EMAIL", to: decryptPii(deps.piiKey, o.email_enc), ...text },
    { kind: "CUSTOMER", id: o.user_id, template: "order.receipt", locale: o.locale, orderId }) ?? { kind: "DONE" };
}
