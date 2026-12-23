// account.passkey_added {user_id}: tells the person a new way into their account exists, in case it wasn't them (SEC-014).
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

export async function sendPasskeyNotice(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale }>(
    "SELECT id, email, locale FROM users WHERE id = $1 AND status = 'ACTIVE' AND email IS NOT NULL", [String(row.payload["user_id"])]);
  const u = rows[0];
  if (!u || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const text = deps.render("MERCHANT", "account.passkey_added", u.locale, "EMAIL", {});
  if (!text) return { kind: "DONE" };
  return await sendOne(deps, { key: row.effectKey, channel: "EMAIL", to: u.email, ...text }, { kind: "USER", id: u.id, template: "account.passkey_added", locale: u.locale, orderId: null }) ?? { kind: "DONE" };
}
