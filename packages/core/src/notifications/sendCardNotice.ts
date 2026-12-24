// account.card_notice {saved_method_id, template}: a card was saved, or may now pay from a chat, in case it wasn't them.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

export async function sendCardNotice(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const template = String(row.payload["template"]);
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale; last4: string }>(
    `SELECT u.id, u.email, u.locale, m.last4 FROM payment_methods_saved m JOIN users u ON u.id = m.user_id
      WHERE m.id = $1 AND m.removed_at IS NULL AND u.status = 'ACTIVE' AND u.email IS NOT NULL`, [String(row.payload["saved_method_id"])]);
  const u = rows[0];
  if (!u || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const text = deps.render("CUSTOMER", template, u.locale, "EMAIL", { last4: u.last4, cards_url: `${deps.webOrigin}/account/payment-methods` });
  if (!text) return { kind: "DONE" };
  return await sendOne(deps, { key: row.effectKey, channel: "EMAIL", to: u.email, ...text }, { kind: "USER", id: u.id, template, locale: u.locale, orderId: null }) ?? { kind: "DONE" };
}
