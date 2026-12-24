// Staff refunds (09 §1, §5; ADM-002, ADM-003). Over a role's limit nothing is paid: the refund waits for a different
// person, and above $100 one of the two is an ADMIN. Limits count every refund on the order. Each step needs a sign-in
// from the last 5 min and is audited with a note.
import { AppError, type OrderRefunds, type RefundPreview, type RefundWantBody } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { deriveRefundDimension, mayApproveRefund, reserveRefund, staffRefundLimit, type RefundResponsibility, type StaffRole } from "@maple/domain";
import type { PoolClient } from "pg";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import {
  addOrderEvent, CANCELABLE_AFTER_ACCEPT, createRefund, feeShareOf, inSystemTx, ledgerOf, lockLedger, queueCancel, refusals, sendApproved, type RefundReason,
} from "../payments/index.ts";
import { priceRefund, readRefunds, wantOf } from "./refundView.ts";

const REFUNDERS = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const missing = () => new AppError("NOT_FOUND", "Order not found");

async function lockOrder(tx: PoolClient, orderId: string, expectedVersion: number | null): Promise<{ status: string }> {
  if (!UUID.test(orderId)) throw missing();
  const o = (await tx.query<{ version: number; fulfillment_status: string }>("SELECT version, fulfillment_status FROM orders WHERE id = $1 FOR UPDATE", [orderId])).rows[0];
  if (!o) throw missing();
  if (expectedVersion !== null && o.version !== expectedVersion) throw new AppError("REVISION_CONFLICT", "This order changed. Reload and try again.");
  return { status: o.fulfillment_status };
}

async function view(tx: PoolClient, actor: AdminActor, orderId: string): Promise<OrderRefunds> {
  const v = await readRefunds(tx, orderId, { userId: actor.userId, role: actor.role });
  if (!v) throw missing();
  return v;
}

export async function getStaffRefunds(deps: AdminDeps, actor: AdminActor, orderId: string): Promise<OrderRefunds> {
  allowRoles(actor, REFUNDERS);
  return inSystemTx(deps.pool, async (tx) => { await lockOrder(tx, orderId, null); return view(tx, actor, orderId); });
}

export async function previewStaffRefund(deps: AdminDeps, actor: AdminActor, orderId: string, want: RefundWantBody, fault: RefundResponsibility): Promise<RefundPreview> {
  allowRoles(actor, REFUNDERS);
  return inSystemTx(deps.pool, async (tx) => {
    await lockOrder(tx, orderId, null);
    const p = await priceRefund(tx, orderId, wantOf(want), fault, (total) => (total <= staffRefundLimit(actor.role) ? "NOW" : "SECOND_PERSON"));
    if (!p) throw missing();
    return { ...p.preview, fee_returned_cents: p.feeReturned, owed_to_restaurant_cents: p.owed };
  });
}

export interface StaffRefundInput {
  readonly orderId: string; readonly expectedVersion: number; readonly want: RefundWantBody; readonly reason: RefundReason;
  readonly fault: RefundResponsibility; readonly note: string;
}

export async function issueStaffRefund(deps: AdminDeps, actor: AdminActor, input: StaffRefundInput): Promise<OrderRefunds> {
  allowRoles(actor, REFUNDERS);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    await lockOrder(tx, input.orderId, input.expectedVersion);
    const r = await createRefund(tx, now, {
      orderId: input.orderId, want: wantOf(input.want), reason: input.reason, responsibility: input.fault,
      requestedBy: { kind: "SUPPORT", id: actor.userId }, actor: { kind: "ADMIN", id: actor.userId },
    }, (total) => (total <= staffRefundLimit(actor.role) ? "NOW" : "WAIT"));
    if (r.waiting) {
      await tx.query("INSERT INTO approval_requests (id, kind, target_id, requested_by, reason, created_at) VALUES ($1, 'REFUND', $2, $3, $4, $5)",
        [uuidv7(now.getTime()), r.refundId, actor.userId, input.note, now]);
    }
    await writeAudit(tx, actor, {
      action: r.waiting ? "refund.ask" : "refund.issue", targetKind: "order", targetId: input.orderId, before: null, reason: input.note, now,
      after: { refund_id: r.refundId, amount_cents: r.amountCents.toString(), fault: input.fault, reason: input.reason },
    });
    return view(tx, actor, input.orderId);
  });
}

interface Waiting { id: string; amount: string; responsibility: RefundResponsibility; requested_by: string; requester_role: StaffRole | null }

async function lockWaiting(tx: PoolClient, orderId: string, refundId: string): Promise<Waiting> {
  if (!UUID.test(refundId)) throw new AppError("NOT_FOUND", "Refund not found");
  const { rows } = await tx.query<Waiting & { status: string }>(
    `SELECT r.id, r.status, r.amount_cents AS amount, r.responsibility, a.requested_by,
       (SELECT role FROM platform_roles p WHERE p.user_id = a.requested_by AND p.revoked_at IS NULL) AS requester_role
     FROM refunds r JOIN approval_requests a ON a.kind = 'REFUND' AND a.target_id = r.id
     WHERE r.id = $1 AND r.order_id = $2 FOR UPDATE OF r, a`, [refundId, orderId]);
  const r = rows[0];
  if (!r) throw new AppError("NOT_FOUND", "Refund not found");
  if (r.status !== "REQUESTED") throw new AppError("INVALID_TRANSITION", "This refund was already decided");
  return r;
}

async function approve(tx: PoolClient, actor: AdminActor, orderId: string, r: Waiting, now: Date): Promise<void> {
  if (r.requested_by === actor.userId) throw new AppError("INVALID_TRANSITION", "A second person has to approve this refund.", { reason: "COSIGN_REQUIRED" });
  const l = await lockLedger(tx, orderId);
  if (!l) throw missing();
  const amount = BigInt(r.amount);
  // Things may have moved while it waited: another refund, a dispute, the asker's role.
  const after = refusals(() => reserveRefund({ ...ledgerOf(l), paymentStatus: l.status, openDispute: l.disputed, amountCents: amount }));
  if (!r.requester_role || !mayApproveRefund(actor.role, r.requester_role, after.refundedCents + after.pendingCents)) {
    throw new AppError("ROLE_NOT_ALLOWED", "Someone with a higher limit has to approve this refund");
  }
  const share = feeShareOf(l, r.responsibility, amount);
  await tx.query(
    `UPDATE refunds SET status = 'APPROVED', approved_by = $2, refund_application_fee_cents = $3, platform_credit_cents = $4,
       allocation = (allocation - 'repaid_undone_cents') || $5::jsonb, version = version + 1 WHERE id = $1`,
    [r.id, actor.userId, share.feeRefundCents, share.platformCreditCents, JSON.stringify(share.repaidUndoneCents > 0n ? { repaid_undone_cents: share.repaidUndoneCents.toString() } : {})]);
  await addOrderEvent(tx, { orderId, type: "refund.requested", dimension: "REFUND", from: "WAITING", to: "PENDING", now, actor: { kind: "ADMIN", id: actor.userId }, data: { refund_id: r.id } });
  await sendApproved(tx, { id: r.id, orderId, dimension: deriveRefundDimension(after), now });
}

async function refuse(tx: PoolClient, actor: AdminActor, orderId: string, r: Waiting, now: Date): Promise<void> {
  await tx.query("UPDATE refunds SET status = 'REJECTED', version = version + 1 WHERE id = $1", [r.id]);
  await tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [orderId]);
  await addOrderEvent(tx, { orderId, type: "refund.refused", dimension: "REFUND", from: "WAITING", to: "REJECTED", now, actor: { kind: "ADMIN", id: actor.userId }, data: { refund_id: r.id } });
}

/** The second person approves, or anyone who may refund (the asker too) turns it down. */
export async function decideStaffRefund(deps: AdminDeps, actor: AdminActor, input: { orderId: string; refundId: string; approve: boolean; note: string }): Promise<OrderRefunds> {
  allowRoles(actor, REFUNDERS);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    await lockOrder(tx, input.orderId, null);
    const r = await lockWaiting(tx, input.orderId, input.refundId);
    await (input.approve ? approve : refuse)(tx, actor, input.orderId, r, now);
    await tx.query("UPDATE approval_requests SET status = $2, approved_by = $3, decided_at = $4 WHERE kind = 'REFUND' AND target_id = $1 AND status = 'PENDING'",
      [r.id, input.approve ? "APPROVED" : "REJECTED", input.approve ? actor.userId : null, now]);
    await writeAudit(tx, actor, {
      action: input.approve ? "refund.approve" : "refund.refuse", targetKind: "order", targetId: input.orderId, before: { status: "REQUESTED" }, reason: input.note, now,
      after: { refund_id: r.id, amount_cents: r.amount, asked_by: r.requested_by },
    });
    return view(tx, actor, input.orderId);
  });
}

/** 09 §1: SUPPORT, OPS and ADMIN may cancel an accepted order that has not left yet. Everything is refunded (04 §7.1). */
export async function cancelOrderByStaff(deps: AdminDeps, actor: AdminActor, input: { orderId: string; expectedVersion: number; note: string }): Promise<OrderRefunds> {
  allowRoles(actor, ["SUPPORT", "OPS", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    const o = await lockOrder(tx, input.orderId, input.expectedVersion);
    if (!(CANCELABLE_AFTER_ACCEPT as readonly string[]).includes(o.status)) throw new AppError("INVALID_TRANSITION", "This order can no longer be canceled");
    await queueCancel(tx, { orderId: input.orderId, why: "SUPPORT", by: { kind: "ADMIN", id: actor.userId }, now });
    await addOrderEvent(tx, { orderId: input.orderId, type: "order.cancel_by_staff", dimension: "NOTE", now, actor: { kind: "ADMIN", id: actor.userId } });
    await tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [input.orderId]);
    await writeAudit(tx, actor, { action: "order.cancel", targetKind: "order", targetId: input.orderId, before: { status: o.status }, after: { canceling: true }, reason: input.note, now });
    return view(tx, actor, input.orderId);
  });
}
