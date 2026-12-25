// The person whose staff role was given, changed or taken away hears it themselves (09 §1), in their own language:
// what changed and who to ask. Queued by admin/staffRoles.ts beside the alert to every ADMIN, as its own effect on the
// same topic. The reason the admin typed is not in it: that is a colleague's free text about the person, and it stays in
// the audit log. The address is read here, after commit; the outbox row holds the person's id and the role only.
import type { Outcome, OutboxRow } from "../outbox/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotificationLocale, NotifyDeps } from "./notifyDeps.ts";

/** Templates that go to the one person in `scope`, never to the ADMINs. */
export const STAFF_NOTICES: ReadonlySet<string> = new Set(["admin.staff_granted_you", "admin.staff_role_changed_you", "admin.staff_revoked_you"]);

export async function sendStaffNotice(deps: NotifyDeps, row: OutboxRow): Promise<Outcome> {
  const template = String(row.payload["template"]);
  // No join to the role: after it was taken away there is none, and the person is still told.
  const { rows } = await deps.pool.query<{ id: string; email: string; locale: NotificationLocale }>(
    "SELECT id, email, locale FROM users WHERE id::text = $1 AND status = 'ACTIVE' AND email IS NOT NULL", [String(row.payload["scope"])]);
  const u = rows[0];
  if (!u || !deps.sender.supports("EMAIL")) return { kind: "DONE" };
  const text = deps.render("MERCHANT", template, u.locale, "EMAIL", { role: String(row.payload["key"]) });
  if (!text) return { kind: "DONE" };
  return await sendOne(deps, { key: `${row.effectKey}:EMAIL:${u.id}`, channel: "EMAIL", to: u.email, ...text }, { kind: "USER", id: u.id, template, locale: u.locale, orderId: null }) ?? { kind: "DONE" };
}
