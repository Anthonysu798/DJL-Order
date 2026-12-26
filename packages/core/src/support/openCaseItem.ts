// support.case {case_id}: puts a customer's problem report in the staff queue (09 §4). An allergic reaction is P0, due
// in 5 minutes, and emails every admin at once; so is a driver who does not feel safe (05 §5). One open item per order and kind: later reports raise its urgency and
// count instead of adding rows. No customer words here, only facts; staff read the words on the order page.
import { inSystemTx, openException, type SystemPaymentsDeps } from "../payments/index.ts";
import { enqueueEffect, type Outcome, type OutboxRow } from "../outbox/index.ts";
import { addStaffNotice } from "../staffNotices/index.ts";

const PLAN = {
  URGENT: { type: "ALLERGY_REPORT", severity: "P0", slaMinutes: 5 },
  HIGH: { type: "CUSTOMER_REPORT", severity: "P1", slaMinutes: 60 },
  NORMAL: { type: "CUSTOMER_REPORT", severity: "P2", slaMinutes: 120 },
} as const;
/** Same queue item as other reports, at the top of it. */
const SAFETY = { type: "CUSTOMER_REPORT", severity: "P0", slaMinutes: 5 } as const;

export async function openCaseItem(deps: Pick<SystemPaymentsDeps, "pool" | "clock">, row: OutboxRow): Promise<Outcome> {
  const now = deps.clock.now();
  await inSystemTx(deps.pool, async (tx) => {
    // A customer's answer puts the case back in our hands, even one we had closed (09 §5). Orders row first, like every writer.
    if (row.payload["message_id"]) {
      await tx.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [row.aggregateId]);
      await tx.query("UPDATE support_cases SET status = 'OPEN', resolution = NULL, resolved_at = NULL, version = version + 1 WHERE id = $1 AND status IN ('WAITING_CUSTOMER', 'WAITING_MERCHANT', 'RESOLVED')", [String(row.payload["case_id"])]);
    }
    const c = (await tx.query<{ order_id: string; store_id: string; category: string; priority: keyof typeof PLAN; channel: string; short_code: string; store_name: string }>(
      `SELECT c.order_id, c.store_id, c.category, c.priority, c.channel, o.short_code, s.name AS store_name
         FROM support_cases c JOIN orders o ON o.id = c.order_id JOIN stores s ON s.id = c.store_id
        WHERE c.id = $1 AND c.status = 'OPEN'`, [String(row.payload["case_id"])])).rows[0];
    if (!c) return; // already closed by staff
    const plan = c.category === "SAFETY" ? SAFETY : PLAN[c.priority];
    await openException(tx, { orderId: c.order_id, storeId: c.store_id, type: plan.type, severity: plan.severity, slaMinutes: plan.slaMinutes, details: { category: c.category, channel: c.channel }, now, notice: false });
    // 09 §17: one notice for the bell, leading to the case: a new case once, and each answer from the customer.
    const caseId = String(row.payload["case_id"]);
    const answer = row.payload["message_id"];
    await addStaffNotice(tx, answer
      ? { kind: "CASE_REPLIED", targetId: caseId, eventKey: `case-reply:${String(answer)}`, now }
      : { kind: "CASE_OPENED", targetId: caseId, eventKey: `case:${caseId}`, now });
    await tx.query(
      `UPDATE order_exceptions SET severity = LEAST(severity, $3), sla_due_at = LEAST(sla_due_at, $4), version = version + 1,
         details = details || jsonb_build_object('reports', (SELECT count(*) FROM support_cases WHERE order_id = $1 AND status = 'OPEN'
           AND (category = 'ALLERGY') = ($2 = 'ALLERGY_REPORT')))
       WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED'`,
      [c.order_id, plan.type, plan.severity, new Date(now.getTime() + plan.slaMinutes * 60_000)]);
    if (plan.severity === "P0" && !row.payload["message_id"]) {
      const kind = plan === SAFETY ? "safety" : "allergy";
      await enqueueEffect(tx, { topic: "admin.alert", aggregateId: c.order_id, effectKey: `${kind}.alert:${c.order_id}:${row.effectKey}`,
        payload: { template: `admin.${kind}`, key: c.short_code, scope: c.store_name } });
      // EC-164: the kitchen must know too, to stop serving that dish. Facts only: never what the customer wrote.
      if (kind === "allergy") for (const channel of ["EMAIL", "SMS"] as const) {
        await enqueueEffect(tx, { topic: "merchant.notify", aggregateId: c.order_id, effectKey: `allergy.store:${c.order_id}:${channel}:${row.effectKey}`,
          payload: { order_id: c.order_id, template: "merchant.allergy_report", channel } });
      }
    }
  });
  return { kind: "DONE" };
}
