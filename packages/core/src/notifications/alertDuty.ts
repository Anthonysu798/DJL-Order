// Tells the person on duty (09 §10, 13 §6.3). A problem used to ring only inside the staff console; now a P0 or P1 also goes by
// email and text to the addresses in the settings, once when it opens and once more when nobody has taken it in time. Steps that
// gave up without an order of their own, and broken invariants, are told as well. Without addresses, the ADMINs get the emails.
import { enqueueEffect, onceOnlyTopics, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { countsTestOrders } from "../figures/index.ts";
import { inSystemTx, type SweepReport, type SystemPaymentsDeps } from "../payments/index.ts";
import { phoneKey } from "../pii/index.ts";
import { sendOne } from "./deliverNotice.ts";
import type { NotifyDeps } from "./notifyDeps.ts";

export interface Duty { readonly emails: readonly string[]; readonly phones: readonly string[] }
const LOOK_BACK = "1 day"; // an old problem is on the list; nobody should be woken for it

export async function alertDuty(deps: Pick<SystemPaymentsDeps, "pool" | "clock"> & { readonly env: string }): Promise<SweepReport> {
  const now = deps.clock.now();
  const { rows } = await deps.pool.query<{ id: string; type: string; severity: string; store: string | null; code: string | null; late: boolean }>(
    `SELECT x.id, x.type, x.severity, s.name AS store, o.short_code AS code, l.late FROM order_exceptions x
       LEFT JOIN stores s ON s.id = x.store_id LEFT JOIN orders o ON o.id = x.order_id CROSS JOIN (VALUES (false), (true)) l(late)
      WHERE x.severity IN ('P0','P1') AND CASE WHEN l.late THEN x.sla_due_at ELSE x.created_at END > $1::timestamptz - interval '${LOOK_BACK}' AND (o.id IS NULL OR o.livemode OR $2)
        AND CASE WHEN l.late THEN x.status = 'OPEN' AND x.sla_due_at < $1 ELSE x.status <> 'RESOLVED' END
        AND NOT EXISTS (SELECT 1 FROM outbox b WHERE b.effect_key = 'duty:' || x.id::text || CASE WHEN l.late THEN ':late' ELSE '' END)
      ORDER BY x.created_at LIMIT 50`, [now, countsTestOrders(deps.env)]);
  // One line an hour for steps that gave up and belong to no order's list: a message, a timer, an event (stuckEffects.ts has the rest).
  const stuck = await deps.pool.query<{ n: number; topics: string }>(
    `SELECT count(*)::int AS n, string_agg(DISTINCT topic, ', ') AS topics FROM outbox
      WHERE status IN ('DEAD','UNKNOWN') AND NOT topic = ANY ($2) AND available_at > $1::timestamptz - interval '1 hour'`, [now, onceOnlyTopics()]);
  const hour = now.toISOString().slice(0, 13);
  const gaveUp = stuck.rows[0];
  await inSystemTx(deps.pool, async (tx) => {
    for (const x of rows) {
      await enqueueEffect(tx, { topic: "duty.alert", aggregateId: x.id, effectKey: `duty:${x.id}${x.late ? ":late" : ""}`, availableAt: now,
        payload: { template: x.late ? "duty.late" : "duty.opened", what: `${x.severity} ${x.type}`, where: [x.store, x.code].filter(Boolean).join(" · ") || "DJL Order" } });
    }
    if (gaveUp && gaveUp.n > 0) {
      await enqueueEffect(tx, { topic: "duty.alert", aggregateId: NOBODY, effectKey: `duty:gave-up:${hour}`, availableAt: now,
        payload: { template: "duty.gave_up", what: String(gaveUp.n), where: gaveUp.topics.slice(0, 200) } });
    }
  });
  return { checked: rows.length, changed: rows.length, failed: 0 };
}

const NOBODY = "00000000-0000-0000-0000-000000000000";

/** A broken invariant is a bug (12 §4): once a day each. */
export async function alertDutyOfInvariants(deps: Pick<SystemPaymentsDeps, "pool" | "clock">, broken: ReadonlyArray<{ readonly id: string; readonly count: number }>): Promise<void> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    for (const b of broken) {
      await enqueueEffect(tx, { topic: "duty.alert", aggregateId: NOBODY, effectKey: `duty:${b.id}:${now.toISOString().slice(0, 10)}`, availableAt: now,
        payload: { template: "duty.invariant", what: b.id, where: String(b.count) } });
    }
  });
}

/** duty.alert {template, what, where}: ids, types and restaurant names only, never a customer. */
export async function sendDutyAlert(deps: NotifyDeps, duty: Duty, row: OutboxRow): Promise<Outcome> {
  const template = String(row.payload["template"]);
  const vars = { what: String(row.payload["what"]), where: String(row.payload["where"]), url: `${deps.webOrigin}/admin/exceptions` };
  const admins = duty.emails.length > 0 ? [] : (await deps.pool.query<{ email: string }>(
    `SELECT DISTINCT u.email FROM platform_roles r JOIN users u ON u.id = r.user_id
      WHERE r.role = 'ADMIN' AND r.revoked_at IS NULL AND u.status = 'ACTIVE' AND u.email IS NOT NULL`)).rows.map((r) => r.email);
  const targets = [
    ...[...duty.emails, ...admins].map((to) => ({ channel: "EMAIL" as const, to })), ...duty.phones.map((to) => ({ channel: "SMS" as const, to })),
  ].filter((t) => deps.sender.supports(t.channel));
  let retry: Outcome | null = null;
  for (const t of targets) {
    const text = deps.render("MERCHANT", template, "en-CA", t.channel, vars);
    if (!text) continue;
    const who = phoneKey(deps.tokenPepper, t.to); // a hash: the row never holds the address
    const r = await sendOne(deps, { key: `${row.effectKey}:${t.channel}:${who}`, channel: t.channel, to: t.to, ...text }, { kind: "DUTY", id: who, template, locale: "en-CA", orderId: null });
    retry ??= r;
  }
  return retry ?? { kind: "DONE" };
}
