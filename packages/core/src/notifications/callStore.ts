// order.call_store {order_id}, a minute and a half after an order came in, or halfway to its deadline if that is sooner (08 §4.4, MRC-010): nobody has taken it, so the restaurant's
// phone rings once. Only a number that was checked by a code, only while the switch and the restaurant's own setting are on.
import { capabilityEnabled } from "../access/index.ts";
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";
import { OWNER_LOCALE } from "./sendNotification.ts";

export const CALL_SWITCH = "notifications.voice_calls";
const STILL_USEFUL_MS = 20_000; // somebody has to walk to the tablet and press Accept

export async function callAboutOrder(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  if (!deps.sender.supports("VOICE")) return { kind: "DONE" };
  const orderId = String(row.payload["order_id"]);
  const { rows } = await deps.pool.query<{ store_id: string; phone: string; province: string; city: string; locale: NotificationLocale }>(
    `SELECT s.id AS store_id, s.phone_e164 AS phone, s.province, s.city, ${OWNER_LOCALE} FROM orders o JOIN stores s ON s.id = o.store_id
     WHERE o.id = $1 AND o.fulfillment_status = 'PLACED' AND o.accept_deadline_at > $2 AND s.order_source = 'DIRECT' AND NOT s.review_only
       AND s.voice_escalation_enabled AND s.phone_verified_at IS NOT NULL`, [orderId, new Date(deps.clock.now().getTime() + STILL_USEFUL_MS)]);
  const s = rows[0];
  if (!s || !(await capabilityEnabled(deps.pool, CALL_SWITCH, { storeId: s.store_id, province: s.province, city: s.city }))) return { kind: "DONE" };
  const text = deps.render("MERCHANT", "order.waiting", s.locale, "VOICE", {});
  if (!text) return { kind: "DONE" };
  return (await sendOne(deps, { key: `${row.effectKey}:VOICE`, channel: "VOICE", to: s.phone, locale: s.locale, ...text },
    { kind: "STORE", id: s.store_id, template: "order.waiting", locale: s.locale, orderId })) ?? { kind: "DONE" };
}
