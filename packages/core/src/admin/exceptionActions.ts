// Exception runbook actions (09 §4): assign, re-query the payment provider, confirm a POS ticket, resolve. Each write
// locks the exception, checks expected_version where the UI shows state, and is audited in the same transaction.
import { AppError, type ExceptionAction, type ExceptionActionResult } from "@maple/contracts";
import { transitionPos, type PosStatus } from "@maple/domain";
import type { PoolClient } from "pg";
import { addOrderEvent, inSystemTx, requeryPayment } from "../payments/index.ts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { redispatch, requeryDelivery } from "./courierActions.ts";
import { EXCEPTION_SELECT, exceptionView, type ExceptionDbRow } from "./exceptionQueue.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAYMENT_TYPES = new Set(["PAYMENT_UNKNOWN", "PAYMENT_MISMATCH", "CAPTURE_FAILED", "REFUND_UNKNOWN", "REFUND_FAILED", "DISPUTE_OPENED", "WEBHOOK_CONFLICT", "DELIVERY_PRICE", "CREDIT_MISMATCH", "CREDIT_REPEAT"]);

async function lockException(tx: PoolClient, id: string): Promise<ExceptionDbRow> {
  if (!UUID.test(id)) throw new AppError("NOT_FOUND", "Exception not found");
  const { rows } = await tx.query<ExceptionDbRow>(`${EXCEPTION_SELECT} WHERE x.id = $1 FOR UPDATE OF x`, [id]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Exception not found");
  return rows[0];
}

const REPORT_TYPES = new Set(["ALLERGY_REPORT", "CUSTOMER_REPORT"]);

/** 09 §1: SUPPORT handles customer reports; FINANCE acts on payment types; OPS and ADMIN on all. */
export function mayAct(actor: AdminActor, x: Pick<ExceptionDbRow, "type">): void {
  if (actor.role === "SUPPORT" && REPORT_TYPES.has(x.type)) return;
  allowRoles(actor, ["OPS", "FINANCE", "ADMIN"]);
  if (actor.role === "FINANCE" && !PAYMENT_TYPES.has(x.type)) throw new AppError("ROLE_NOT_ALLOWED", "Your role cannot act on this exception");
}

/** The open reports behind a queue item: allergies have their own item. $1 order, $2 allergy or not. */
const OPEN_CASES = "order_id = $1 AND status NOT IN ('RESOLVED', 'CLOSED') AND (category = 'ALLERGY') = $2";

/** 09 §1: a colleague's report is theirs, to take and to close. That holds for the item and for the reports behind it. */
async function notAColleagues(tx: PoolClient, actor: AdminActor, x: ExceptionDbRow): Promise<void> {
  if (actor.role !== "SUPPORT") return;
  const theirs = x.order_id && (await tx.query(
    `SELECT 1 FROM support_cases WHERE ${OPEN_CASES} AND assigned_to IS NOT NULL AND assigned_to <> $3 LIMIT 1`, [x.order_id, x.type === "ALLERGY_REPORT", actor.userId])).rowCount;
  if (theirs || (x.assigned_to !== null && x.assigned_to !== actor.userId)) throw new AppError("ROLE_NOT_ALLOWED", "Someone else has this item. Ask operations to hand it over.");
}

function checkVersion(x: ExceptionDbRow, expected: number): void {
  if (x.version !== expected) throw new AppError("REVISION_CONFLICT", "This exception changed. Reload and try again.");
}

async function closeIfLast(tx: PoolClient, orderId: string | null): Promise<void> {
  if (!orderId) return;
  await tx.query(
    `UPDATE orders SET exception_status = 'CLEAR', version = version + 1 WHERE id = $1 AND exception_status = 'OPEN'
       AND NOT EXISTS (SELECT 1 FROM order_exceptions WHERE order_id = $1 AND status <> 'RESOLVED')`, [orderId]);
}

async function courierWrite(tx: PoolClient, actor: AdminActor, x: ExceptionDbRow, a: Extract<ExceptionAction, { action: "redispatch" | "requery_delivery" }>, now: Date) {
  checkVersion(x, a.expected_version);
  if (x.status === "RESOLVED") throw new AppError("VALIDATION_FAILED", "Already resolved");
  if (!x.order_id || x.type !== (a.action === "redispatch" ? "DELIVERY_NO_COURIER" : "DELIVERY_UNKNOWN")) throw new AppError("VALIDATION_FAILED", "This action doesn't fit this item");
  const after = a.action === "redispatch" ? { attempt: await redispatch(tx, actor, x.order_id, now) } : null;
  if (!after) await requeryDelivery(tx, x.order_id, now);
  await tx.query("UPDATE order_exceptions SET details = details || $2::jsonb, version = version + 1 WHERE id = $1", [x.id, JSON.stringify({ [`last_${a.action}_at`]: now.toISOString() })]);
  await writeAudit(tx, actor, { action: `exception.${a.action}`, targetKind: "order", targetId: x.order_id, before: null, after, reason: a.reason, now });
}

async function applyWrite(tx: PoolClient, deps: AdminDeps, actor: AdminActor, x: ExceptionDbRow, a: Exclude<ExceptionAction, { action: "requery_payment" }>) {
  const now = deps.clock.now();
  if (a.action === "assign") {
    checkVersion(x, a.expected_version);
    // Taking an item opens the customer's contact details to SUPPORT (revealContact.ts): never a closed one, never a colleague's.
    if (x.status === "RESOLVED") throw new AppError("VALIDATION_FAILED", "Already resolved");
    await notAColleagues(tx, actor, x);
    await tx.query("UPDATE order_exceptions SET assigned_to = $2, status = 'IN_PROGRESS', version = version + 1 WHERE id = $1", [x.id, actor.userId]);
    await writeAudit(tx, actor, { action: "exception.assign", targetKind: "order_exception", targetId: x.id, before: { assigned: x.assigned_to !== null }, after: { assigned_to: actor.userId }, reason: null, now });
    return;
  }
  if (a.action === "redispatch" || a.action === "requery_delivery") return courierWrite(tx, actor, x, a, now);
  if (a.action === "mark_pos_confirmed") {
    checkVersion(x, a.expected_version);
    if (x.type !== "POS_UNKNOWN" || !x.order_id) throw new AppError("VALIDATION_FAILED", "Only an unknown POS ticket can be confirmed");
    const o = (await tx.query<{ pos_status: PosStatus }>("SELECT pos_status FROM orders WHERE id = $1 FOR UPDATE", [x.order_id])).rows[0];
    if (!o) throw new AppError("NOT_FOUND", "Order not found");
    transitionPos(o.pos_status, "SUBMITTED");
    await tx.query("UPDATE orders SET pos_status = 'SUBMITTED', version = version + 1 WHERE id = $1", [x.order_id]);
    await addOrderEvent(tx, { orderId: x.order_id, type: "pos.confirmed_by_ops", dimension: "POS", from: o.pos_status, to: "SUBMITTED", now });
    await writeAudit(tx, actor, { action: "exception.mark_pos_confirmed", targetKind: "order", targetId: x.order_id, before: { pos_status: o.pos_status }, after: { pos_status: "SUBMITTED" }, reason: a.reason, now });
    return;
  }
  checkVersion(x, a.expected_version);
  if (x.status === "RESOLVED") throw new AppError("VALIDATION_FAILED", "Already resolved");
  await notAColleagues(tx, actor, x);
  // Closing it lets held food go out after the stop: the same proof as lifting the stop, and never about one's own restaurant.
  if (x.type === "SAFETY_STOP" && x.store_id) await assertNotOwnBusiness(tx, actor, x.store_id);
  await tx.query(
    `UPDATE order_exceptions SET status = 'RESOLVED', resolution_code = $2, resolution_note = $3, resolved_at = $4, resolved_by_kind = 'ADMIN',
       resolved_by_id = $5, version = version + 1 WHERE id = $1`, [x.id, a.code, a.note, now, actor.userId]);
  if (REPORT_TYPES.has(x.type) && x.order_id) {
    // A report that came in after this page loaded bumped the version, so it can't be closed unseen.
    await tx.query(
      `UPDATE support_cases SET status = 'RESOLVED', resolution = $3, resolved_at = $4, assigned_to = $5, version = version + 1
       WHERE ${OPEN_CASES}`, [x.order_id, x.type === "ALLERGY_REPORT", a.code, now, actor.userId]);
  }
  await closeIfLast(tx, x.order_id);
  await writeAudit(tx, actor, { action: "exception.resolve", targetKind: "order_exception", targetId: x.id, before: { status: x.status }, after: { status: "RESOLVED", code: a.code }, reason: a.note, now });
}

export async function actOnException(deps: AdminDeps, actor: AdminActor, id: string, a: ExceptionAction): Promise<ExceptionActionResult> {
  const x0 = await inSystemTx(deps.pool, async (tx) => { const x = await lockException(tx, id); mayAct(actor, x); return x; });
  // Re-querying or closing a payment exception can move or settle money: it needs a fresh proof of the user.
  if (a.action === "requery_payment" || (a.action === "resolve" && (PAYMENT_TYPES.has(x0.type) || x0.type === "SAFETY_STOP"))) assertRecentAdminAuth(actor, deps.clock.now());
  let requery: ExceptionActionResult["requery"];
  if (a.action === "requery_payment") {
    if (!x0.order_id || !PAYMENT_TYPES.has(x0.type)) throw new AppError("VALIDATION_FAILED", "This exception has no payment to re-query");
    // The action carries no version, and a re-query can re-arm a capture: a page left open must not do that to a closed item.
    if (x0.status === "RESOLVED") throw new AppError("VALIDATION_FAILED", "Already resolved");
    const r = await requeryPayment(deps, x0.order_id); // provider read happens outside any transaction (AGENTS §5)
    requery = { provider_status: r.providerStatus, payment_status: r.paymentStatus, applied: r.applied };
    await inSystemTx(deps.pool, async (tx) => {
      const x = await lockException(tx, id);
      await tx.query("UPDATE order_exceptions SET details = details || $2::jsonb, version = version + 1 WHERE id = $1",
        [x.id, JSON.stringify({ last_requery: requery?.provider_status, last_requery_applied: requery?.applied, last_requery_at: deps.clock.now().toISOString() })]);
      await writeAudit(tx, actor, { action: "exception.requery_payment", targetKind: "order", targetId: x0.order_id ?? "", before: null, after: requery, reason: a.reason, now: deps.clock.now() });
    });
  } else {
    await inSystemTx(deps.pool, async (tx) => applyWrite(tx, deps, actor, await lockException(tx, id), a));
  }
  const fresh = (await deps.pool.query<ExceptionDbRow>(`${EXCEPTION_SELECT} WHERE x.id = $1`, [id])).rows[0];
  if (!fresh) throw new AppError("NOT_FOUND", "Exception not found");
  return { exception: exceptionView(fresh, actor, deps.clock.now()), ...(requery ? { requery } : {}) };
}
