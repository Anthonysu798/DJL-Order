// Staff work on a case (09 §5): write to the customer, to the restaurant or to colleagues; take it; close it; open it again.
// Every step is audited without the words. Closing the last report of its kind closes the queue item with it.
import { AppError, type SupportCaseAction, type SupportCaseDetail, type SupportMessageBody } from "@maple/contracts";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { allowRoles, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { cleanCustomerText } from "../orders/index.ts";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, inSystemTx } from "../payments/index.ts";
import { CASE_ROLES, isDone, lockCase, type CaseDbRow } from "./caseRows.ts";
import { caseDetail } from "./listCases.ts";

const queueType = (c: CaseDbRow) => (c.category === "ALLERGY" ? "ALLERGY_REPORT" : "CUSTOMER_REPORT");

/** The request's key decides the id, so a repeated request finds its first message instead of sending a second. */
function messageIdOf(userId: string, caseId: string, idem: string): string {
  const h = createHash("sha256").update(`${userId}\u0000${caseId}\u0000${idem}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function sendSupportMessage(deps: AdminDeps, actor: AdminActor, id: string, input: SupportMessageBody, idem: string): Promise<SupportCaseDetail> {
  allowRoles(actor, CASE_ROLES);
  const body = cleanCustomerText(input.body, 2_000);
  if (!body) throw new AppError("VALIDATION_FAILED", "Write a message", { field: "body" });
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const c = await lockCase(tx, id);
    if (input.thread !== "INTERNAL") {
      await notAColleagues(tx, actor, c); // a note is for everyone; the customer and the restaurant hear from one person
      if (isDone(c.status)) throw new AppError("INVALID_TRANSITION", "Open this case again first");
      if (!c.order_id) throw new AppError("INVALID_TRANSITION", "This case has no order to write about");
      // A driver's safety report is about the customer. Nothing on it may reach them.
      if (c.category === "SAFETY" && input.thread === "CUSTOMER") throw new AppError("INVALID_TRANSITION", "A driver's report can't be answered to the customer");
    }
    const messageId = messageIdOf(actor.userId, id, idem);
    const added = await tx.query(
      "INSERT INTO support_messages (id, case_id, order_id, thread, author, author_id, body, created_at) VALUES ($1, $2, $3, $4, 'STAFF', $5, $6, $7) ON CONFLICT (id) DO NOTHING",
      [messageId, id, c.order_id, input.thread, actor.userId, body, now]);
    if (added.rowCount === 0) return caseDetail(tx, deps, actor, id); // the same send again: one message, one email
    if (input.thread !== "INTERNAL" && c.order_id) {
      const toCustomer = input.thread === "CUSTOMER";
      await tx.query("UPDATE support_cases SET status = $2, assigned_to = COALESCE(assigned_to, $3), version = version + 1 WHERE id = $1", [id, toCustomer ? "WAITING_CUSTOMER" : "WAITING_MERCHANT", actor.userId]);
      // Whoever answers has the queue item too, so a colleague can't take it from under them.
      await tx.query("UPDATE order_exceptions SET assigned_to = $3, status = 'IN_PROGRESS', version = version + 1 WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED' AND assigned_to IS NULL",
        [c.order_id, queueType(c), c.assigned_to ?? actor.userId]);
      const about = { aggregateId: c.order_id, effectKey: `support.message:${messageId}` };
      await enqueueEffect(tx, toCustomer
        ? { topic: "notify.send", ...about, payload: { order_id: c.order_id, audience: "CUSTOMER", template: "support.reply", message_id: messageId } }
        : { topic: "merchant.notify", ...about, payload: { order_id: c.order_id, template: "support.message", channel: "EMAIL", message_id: messageId } });
      // On the order's history without the words; the restaurant's open board refreshes from it.
      await addOrderEvent(tx, { orderId: c.order_id, type: `support.message_${toCustomer ? "customer" : "restaurant"}`, dimension: "NOTE", now, actor: { kind: "ADMIN", id: actor.userId } });
    }
    await writeAudit(tx, actor, { action: "support.message", targetKind: "support_case", targetId: id, before: { status: c.status }, after: { thread: input.thread, message_id: messageId }, reason: null, now });
    return caseDetail(tx, deps, actor, id);
  });
}

/** 09 §1: SUPPORT works on its own cases. A colleague's is theirs to answer for, closed or not. */
async function notAColleagues(tx: PoolClient, actor: AdminActor, c: CaseDbRow): Promise<void> {
  if (actor.role !== "SUPPORT") return;
  const theirs = await tx.query("SELECT 1 FROM order_exceptions WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED' AND assigned_to IS NOT NULL AND assigned_to <> $3", [c.order_id, queueType(c), actor.userId]);
  if ((c.assigned_to && c.assigned_to !== actor.userId) || theirs.rows.length > 0) throw new AppError("ROLE_NOT_ALLOWED", "Someone else has this case. Ask operations to hand it over.");
}

/** The queue item and the case are the same work, so they are taken together. */
async function take(tx: PoolClient, actor: AdminActor, c: CaseDbRow): Promise<void> {
  if (isDone(c.status)) throw new AppError("INVALID_TRANSITION", "Already closed");
  await tx.query("UPDATE support_cases SET assigned_to = $2, version = version + 1 WHERE id = $1", [c.id, actor.userId]);
  await tx.query("UPDATE order_exceptions SET assigned_to = $3, status = 'IN_PROGRESS', version = version + 1 WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED'", [c.order_id, queueType(c), actor.userId]);
}

async function close(tx: PoolClient, actor: AdminActor, c: CaseDbRow, reason: string, now: Date): Promise<void> {
  if (isDone(c.status)) throw new AppError("INVALID_TRANSITION", "Already closed");
  await tx.query("UPDATE support_cases SET status = 'RESOLVED', resolution = 'CUSTOMER_CONTACTED', resolved_at = $2, assigned_to = COALESCE(assigned_to, $3), version = version + 1 WHERE id = $1", [c.id, now, actor.userId]);
  if (!c.order_id) return;
  const closed = await tx.query(
    `UPDATE order_exceptions SET status = 'RESOLVED', resolution_code = 'CUSTOMER_CONTACTED', resolution_note = $3, resolved_at = $4, resolved_by_kind = 'ADMIN', resolved_by_id = $5, version = version + 1
      WHERE order_id = $1 AND type = $2 AND status <> 'RESOLVED' AND NOT EXISTS (
        SELECT 1 FROM support_cases WHERE order_id = $1 AND status NOT IN ('RESOLVED', 'CLOSED') AND (category = 'ALLERGY') = ($2 = 'ALLERGY_REPORT'))`,
    [c.order_id, queueType(c), reason, now, actor.userId]);
  if (closed.rowCount) {
    await tx.query(
      `UPDATE orders SET exception_status = 'CLEAR', version = version + 1 WHERE id = $1 AND exception_status = 'OPEN'
         AND NOT EXISTS (SELECT 1 FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED')`, [c.order_id]);
  }
}

async function reopen(tx: PoolClient, c: CaseDbRow, now: Date): Promise<void> {
  if (!isDone(c.status)) throw new AppError("INVALID_TRANSITION", "This case is already open");
  await tx.query("UPDATE support_cases SET status = 'OPEN', resolution = NULL, resolved_at = NULL, version = version + 1 WHERE id = $1", [c.id]);
  if (c.order_id) await enqueueEffect(tx, { topic: "support.case", aggregateId: c.order_id, effectKey: `support.case:${c.id}:${now.getTime()}`, payload: { case_id: c.id } });
}

export async function actOnSupportCase(deps: AdminDeps, actor: AdminActor, id: string, a: SupportCaseAction): Promise<SupportCaseDetail> {
  allowRoles(actor, CASE_ROLES);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const c = await lockCase(tx, id);
    if (c.version !== a.expected_version) throw new AppError("REVISION_CONFLICT", "This case changed. Reload and try again.");
    await notAColleagues(tx, actor, c);
    if (a.action === "take") await take(tx, actor, c);
    else if (a.action === "close") await close(tx, actor, c, a.reason, now);
    else await reopen(tx, c, now);
    await writeAudit(tx, actor, { action: `support.${a.action}`, targetKind: "support_case", targetId: id, before: { status: c.status, assigned: c.assigned_to !== null }, after: null, reason: a.action === "take" ? null : a.reason, now });
    return caseDetail(tx, deps, actor, id);
  });
}
