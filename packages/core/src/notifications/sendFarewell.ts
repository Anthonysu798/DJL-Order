// account.farewell {request_id}: the last email to someone whose account is about to be erased (EC-200). Sent an hour
// before, while the address still exists; if the account was already erased there is nobody left to write to.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

export async function sendFarewell(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale }>(
    `SELECT u.id, u.email, u.locale FROM data_subject_requests d JOIN users u ON u.id = d.user_id
      WHERE d.id = $1 AND d.kind = 'DELETION' AND d.status = 'IN_PROGRESS' AND u.email IS NOT NULL`, [String(row.payload["request_id"])]);
  const u = rows[0];
  if (!u || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const text = deps.render("CUSTOMER", "account.farewell", u.locale, "EMAIL", {});
  if (!text) return { kind: "DONE" };
  return await sendOne(deps, { key: row.effectKey, channel: "EMAIL", to: u.email, ...text }, { kind: "USER", id: u.id, template: "account.farewell", locale: u.locale, orderId: null }) ?? { kind: "DONE" };
}
