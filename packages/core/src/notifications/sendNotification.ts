// notify.send {order_id, audience: CUSTOMER, template} and merchant.notify {order_id|store_id, template, channel}.
// Contact details are decrypted only here, in the worker, and go only to the sender; the notifications row keeps
// template, channel and status — never the address or the text (AGENTS §5 Privacy).
import { LOCALE_URL_PREFIX } from "@maple/contracts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { trackingToken } from "../orders/index.ts";
import { decryptPii, phoneKey } from "../pii/index.ts";
import { record, sendOne } from "./deliverNotice.ts";
import { blockerFacts, creditPayoutFacts, disputeFacts, feeFacts, messageFacts, payoutFacts, permitFacts, tillFacts, type Facts } from "./noticeFacts.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";
import { pushToFollowers } from "./pushToFollowers.ts";
import type { OutboundChannel } from "@maple/adapters";

interface CustomerRow {
  user_id: string; cart_id: string; short_code: string; store_name: string; pickup_name: string; promised_ready_at: Date | null; dropoff_code: string | null;
  email_enc: Buffer | null; phone_enc: Buffer | null; locale: NotificationLocale; livemode: boolean; total_cents: string;
}

/** Templates that also go by SMS when the customer gave a phone (time-sensitive ones only, 08 §6). */
const SMS_TEMPLATES = new Set(["order.placed", "order.accepted_with_changes", "order.ready", "order.delayed.1", "order.delayed.2", "order.rejected", "order.expired", "order.canceled_by_restaurant",
  "order.out_for_delivery", "order.out_for_delivery_code", "order.delivery_failed"]);

async function refundedAmount(deps: NotifyDeps, orderId: string, refundId: string): Promise<string> {
  const { rows } = await deps.pool.query<{ amount: string }>("SELECT amount_cents AS amount FROM refunds WHERE id = $1 AND order_id = $2", [refundId, orderId]);
  if (!rows[0]) throw new Error("refund not found");
  return rows[0].amount;
}

export async function sendCustomerNotification(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const orderId = String(row.payload["order_id"]);
  const template = String(row.payload["template"]);
  const { rows } = await deps.pool.query<CustomerRow>(
    `SELECT o.user_id, o.cart_id, o.short_code, s.name AS store_name, o.customer_name_for_pickup AS pickup_name, o.promised_ready_at, o.dropoff_code,
       c.contact_email_enc AS email_enc, c.contact_phone_enc AS phone_enc,
       COALESCE(c.locale, u.locale) AS locale, o.livemode, o.total_cents -- the language the order was placed in (M8 A8)
     FROM orders o JOIN stores s ON s.id = o.store_id JOIN checkouts c ON c.id = o.checkout_id JOIN users u ON u.id = o.user_id
     WHERE o.id = $1`, [orderId]);
  const o = rows[0];
  if (!o) return { kind: "DEAD", error: "order not found" };
  const key = trackingToken(deps.tokenPepper, orderId, o.cart_id);
  const vars = {
    code: o.short_code, store: o.store_name, name: o.pickup_name.split(" ")[0] ?? "", track_url: `${deps.webOrigin}/o/${orderId}#t=${key}`, help_url: `${deps.webOrigin}/help/orders/${orderId}#t=${key}`,
    ...await messageFacts(deps, row, "CUSTOMER"),
    ready_at: o.promised_ready_at?.toISOString() ?? "", dropoff_code: o.dropoff_code ?? "",
    // Loaded here, not queued: the message always says what was actually refunded. The worker formats it per language.
    ...(typeof row.payload["refund_id"] === "string" ? { amount_cents: await refundedAmount(deps, orderId, row.payload["refund_id"]) } : {}),
    ...(template === "order.accepted_with_changes" ? { amount_cents: o.total_cents } : {}), // EC-083: what they pay now
  };
  const targets: Array<{ channel: OutboundChannel; to: string }> = [];
  if (o.email_enc && deps.sender.supports("EMAIL")) targets.push({ channel: "EMAIL", to: decryptPii(deps.piiKey, o.email_enc) });
  if (o.phone_enc && SMS_TEMPLATES.has(template) && deps.sender.supports("SMS")) targets.push({ channel: "SMS", to: decryptPii(deps.piiKey, o.phone_enc) });
  let retry: Outcome | null = null;
  for (const t of targets) {
    const text = deps.render("CUSTOMER", template, o.locale, t.channel, vars);
    if (!text) continue;
    const r = await sendOne(deps, { key: `${row.effectKey}:${t.channel}`, channel: t.channel, to: t.to, ...text },
      { kind: "CUSTOMER", id: o.user_id, template, locale: o.locale, orderId });
    retry ??= r; // one channel's retry never blocks the other channel's send
  }
  retry ??= await pushToFollowers(deps, row, { orderId, userId: o.user_id, template, locale: o.locale, vars });
  return retry ?? { kind: "DONE" };
}

/** Store alerts go out in the store owner's account language (M8 A8); en-CA when no owner is set. */
export const OWNER_LOCALE = `COALESCE((SELECT u.locale FROM merchant_members m JOIN users u ON u.id = m.user_id
   WHERE m.merchant_id = s.merchant_id AND m.role = 'OWNER' AND m.revoked_at IS NULL ORDER BY m.created_at LIMIT 1), 'en-CA') AS locale`;

/** Every active owner of the store, each in their own language. The reviewer's note is loaded here, not queued. */
async function emailOwners(deps: NotifyDeps, row: OutboxRow, s: { id: string; name: string; template: string; orderId: string | null; code: string; facts: Facts }): Promise<Outcome> {
  if (!deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale; note: string | null }>(
    `SELECT u.id, u.email, u.locale, s.review_note AS note FROM stores s JOIN merchant_members m ON m.merchant_id = s.merchant_id JOIN users u ON u.id = m.user_id
     WHERE s.id = $1 AND m.role = 'OWNER' AND m.revoked_at IS NULL AND (m.store_ids IS NULL OR s.id = ANY (m.store_ids))
       AND u.status = 'ACTIVE' AND u.email IS NOT NULL ORDER BY m.created_at`, [s.id]);
  let retry: Outcome | null = null;
  for (const o of rows) {
    const text = deps.render("MERCHANT", s.template, o.locale, "EMAIL",
      { ...s.facts, store: s.name, code: s.code, note: o.note ?? "", dashboard_url: `${deps.webOrigin}/${LOCALE_URL_PREFIX[o.locale]}/m` });
    if (!text) continue;
    const r = await sendOne(deps, { key: `${row.effectKey}:EMAIL:${o.id}`, channel: "EMAIL", to: o.email, ...text },
      { kind: "USER", id: o.id, template: s.template, locale: o.locale, orderId: s.orderId });
    retry ??= r;
  }
  return retry ?? { kind: "DONE" };
}

/** Board alerts: an IN_APP row the dashboard reads (push delivery lands with web push keys, M6) and SMS to the
 * store's alert numbers (auto-pause, 08 §6), or email to its owners (review decisions, 08 §3), as the notice asks. */
export async function sendMerchantNotification(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const template = String(row.payload["template"]);
  const orderId = typeof row.payload["order_id"] === "string" ? row.payload["order_id"] : null;
  const { rows } = await deps.pool.query<{ store_id: string; store_name: string; short_code: string | null; total_cents: string | null; phone: string; sms: Buffer[]; locale: NotificationLocale }>(
    orderId
      ? `SELECT s.id AS store_id, s.name AS store_name, o.short_code, o.total_cents, s.phone_e164 AS phone, s.notify_sms_e164_enc AS sms, ${OWNER_LOCALE} FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = $1`
      : `SELECT s.id AS store_id, s.name AS store_name, NULL AS short_code, NULL AS total_cents, s.phone_e164 AS phone, s.notify_sms_e164_enc AS sms, ${OWNER_LOCALE} FROM stores s WHERE s.id = $1`,
    [orderId ?? String(row.payload["store_id"])]);
  const s = rows[0];
  if (!s) return { kind: "DEAD", error: "store not found" };
  await record(deps, { key: `${row.effectKey}:IN_APP`, kind: "STORE", id: s.store_id, channel: "IN_APP", template, locale: s.locale, orderId, status: "SENT", providerId: null });
  if (row.payload["channel"] === "EMAIL") {
    const fee = await feeFacts(deps, row, template);
    const about = await disputeFacts(deps, row, fee.template);
    const facts = { ...fee.facts, ...about.facts, ...await messageFacts(deps, row, "RESTAURANT"), ...await permitFacts(deps, row), ...await payoutFacts(deps, row), ...await creditPayoutFacts(deps, row), ...blockerFacts(row), ...await tillFacts(deps, template, { orderId, storeId: s.store_id }) };
    return emailOwners(deps, row, { id: s.store_id, name: s.store_name, template: about.template, orderId, code: s.short_code ?? "", facts });
  }
  if (row.payload["channel"] !== "SMS") return { kind: "DONE" };
  // Without a text provider the owners get the same words by email: a sleeping tablet must never be the only place that knows (MRC-013).
  if (!deps.sender.supports("SMS")) {
    return emailOwners(deps, row, { id: s.store_id, name: s.store_name, template, orderId, code: s.short_code ?? "",
      facts: { ...await tillFacts(deps, template, { orderId, storeId: s.store_id }), ...(s.total_cents ? { amount_cents: s.total_cents } : {}) } });
  }
  const text = deps.render("MERCHANT", template, s.locale, "SMS", { ...await tillFacts(deps, template, { orderId, storeId: s.store_id }), store: s.store_name, code: s.short_code ?? "", ...(s.total_cents ? { amount_cents: s.total_cents } : {}) });
  if (!text) return { kind: "DONE" };
  let retry: Outcome | null = null;
  // Until someone adds an alert number, the store's own phone is the best we have (08 §4.7).
  const numbers = s.sms.length > 0 ? s.sms.map((sealed) => decryptPii(deps.piiKey, sealed)) : [s.phone];
  for (const to of numbers) {
    const r = await sendOne(deps, { key: `${row.effectKey}:SMS:${phoneKey(deps.tokenPepper, to)}`, channel: "SMS", to, ...text },
      { kind: "STORE", id: s.store_id, template, locale: s.locale, orderId });
    retry ??= r;
  }
  return retry ?? { kind: "DONE" };
}
