// admin.alert {template, key, scope}: emails every active ADMIN (ADM-008, 09 §3.3) in their own language. A reset also
// reaches the person it was done to, whatever their role. A change to someone's staff role queues a second effect here
// for that person alone (sendStaffNotice.ts).
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";
import { sendStaffNotice, STAFF_NOTICES } from "./sendStaffNotice.ts";

export async function sendAdminAlert(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const template = String(row.payload["template"]);
  if (STAFF_NOTICES.has(template)) return sendStaffNotice(deps, row);
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale }>(
    `SELECT u.id, u.email, u.locale FROM platform_roles r JOIN users u ON u.id = r.user_id
     WHERE (r.role = 'ADMIN' OR r.user_id::text = $1) AND r.revoked_at IS NULL AND u.status = 'ACTIVE' AND u.email IS NOT NULL ORDER BY u.id`,
    [template === "admin.mfa_reset" ? row.payload["key"] : null]);
  if (!deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const { fallback, actor } = row.payload;
  const vars = { key: String(row.payload["key"]), scope: String(row.payload["scope"]), ...(typeof actor === "string" ? { actor } : {}) };
  let retry: Outcome | null = null;
  for (const a of rows) {
    // A change nobody is told about is worse than one told in general words: without its own text, the fallback goes out.
    const text = deps.render("MERCHANT", template, a.locale, "EMAIL", vars) ?? (typeof fallback === "string" ? deps.render("MERCHANT", fallback, a.locale, "EMAIL", vars) : null);
    if (!text) continue;
    const r = await sendOne(deps, { key: `${row.effectKey}:EMAIL:${a.id}`, channel: "EMAIL", to: a.email, ...text },
      { kind: "USER", id: a.id, template, locale: a.locale, orderId: null });
    retry ??= r;
  }
  return retry ?? { kind: "DONE" };
}
