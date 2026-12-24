// What can still be refunded on one order, and what already was (08 §9, 09 §5). Shared by the restaurant's screen and
// the staff console; the caller has already checked who may see the order.
import type { OrderRefunds, RefundPreview, RefundRow, RefundWantBody } from "@maple/contracts";
import { mayApproveRefund, refundableQuantity, reserveRefund, toJsonCents, type RefundResponsibility, type StaffRole } from "@maple/domain";
import type { PoolClient } from "pg";
import { leftToRefund, ledgerOf, lockLedger, refundableLines, refusals, splitRefund, type LedgerRow, type RefundWant } from "../payments/index.ts";

interface Row { id: string; amount_cents: string; status: RefundRow["status"]; reason: string; responsibility: string; created_at: Date; requested_by_kind: string; requested_by_id: string | null; requester_role: StaffRole | null }
export interface StaffViewer { readonly userId: string; readonly role: StaffRole }

const blockedBy = (l: LedgerRow): OrderRefunds["blocked"] =>
  l.status !== "CAPTURED" ? "NOT_CHARGED" : l.disputed ? "DISPUTED" : leftToRefund(l) <= 0n ? "NOTHING_LEFT" : null;

/** Contract body → what core works with. */
export const wantOf = (w: RefundWantBody): RefundWant =>
  "lines" in w ? { lines: w.lines.map((l) => ({ orderItemId: l.order_item_id, quantity: l.quantity })) } : { amountCents: BigInt(w.amount_cents) };

async function refundRows(tx: PoolClient, orderId: string, staff: boolean): Promise<Row[]> {
  // platform_roles is out of reach on the restaurant's connection, and not its business either.
  const role = staff ? "(SELECT role FROM platform_roles p WHERE p.user_id::text = r.requested_by_id AND p.revoked_at IS NULL)" : "NULL";
  const { rows } = await tx.query<Row>(
    `SELECT r.id, r.amount_cents, r.status, r.reason, r.responsibility, r.created_at, r.requested_by_kind, r.requested_by_id, ${role} AS requester_role
     FROM refunds r WHERE r.order_id = $1 ORDER BY r.created_at DESC LIMIT 50`, [orderId]);
  return rows;
}

/** The newest delivery a courier company really took on, on the restaurant's own account. */
async function courierClaim(tx: PoolClient, orderId: string): Promise<OrderRefunds["courier_claim"] | null> {
  const { rows } = await tx.query<{ provider: "UBER_DIRECT" | "DOORDASH_DRIVE" | "MOCK"; number: string }>(
    `SELECT provider, left(provider_delivery_id, 200) AS number FROM deliveries
     WHERE order_id = $1 AND billed_to = 'RESTAURANT' AND provider <> 'MERCHANT' AND provider_delivery_id IS NOT NULL ORDER BY attempt DESC LIMIT 1`, [orderId]);
  return rows[0] ? { provider: rows[0].provider, delivery_number: rows[0].number } : null;
}

export async function readRefunds(tx: PoolClient, orderId: string, viewer: StaffViewer | null): Promise<OrderRefunds | null> {
  const l = await lockLedger(tx, orderId);
  const o = (await tx.query<{ version: number; fulfillment_status: string }>("SELECT version, fulfillment_status FROM orders WHERE id = $1", [orderId])).rows[0];
  if (!l || !o) return null;
  const spent = BigInt(l.refunded) + BigInt(l.pending);
  const row = (r: Row): RefundRow => ({
    refund_id: r.id, amount_cents: toJsonCents(BigInt(r.amount_cents)), status: r.status, reason: r.reason, fault: r.responsibility,
    created_at: r.created_at.toISOString(), by: r.requested_by_kind === "MERCHANT" ? "RESTAURANT" : "MAPLE",
    ...(viewer && r.status === "REQUESTED" ? {
      mine: r.requested_by_id === viewer.userId,
      may_approve: r.requested_by_id !== viewer.userId && r.requester_role !== null
        && mayApproveRefund(viewer.role, r.requester_role, spent + BigInt(r.amount_cents)),
    } : {}),
  });
  const left = leftToRefund(l);
  const claim = l.billed_to === "RESTAURANT" ? await courierClaim(tx, orderId) : null;
  return {
    order_id: orderId, version: o.version, blocked: blockedBy(l), charged_cents: toJsonCents(BigInt(l.captured)),
    refunded_cents: toJsonCents(BigInt(l.refunded)), left_cents: toJsonCents(left > 0n ? left : 0n),
    items: (await refundableLines(tx, orderId)).filter((i) => refundableQuantity(i) > 0).slice(0, 50)
      .map((i) => ({ order_item_id: i.orderItemId, name: i.name.slice(0, 120), quantity_left: refundableQuantity(i) })),
    refunds: (await refundRows(tx, orderId, viewer !== null)).map(row),
    can_cancel: ["ACCEPTED", "PREPARING", "READY"].includes(o.fulfillment_status), ...(claim ? { courier_claim: claim } : {}), ...(l.credit_cents > 0 ? { credit_cents: l.credit_cents } : {}),
  };
}

/** The same sums as issuing, without writing. `decide` gets everything refunded on the order including this one. */
export async function priceRefund(tx: PoolClient, orderId: string, want: RefundWant, fault: RefundResponsibility, decide: (total: bigint) => RefundPreview["decision"]) {
  const l = await lockLedger(tx, orderId);
  if (!l) return null;
  const s = await splitRefund(tx, orderId, l, want, fault);
  const after = refusals(() => reserveRefund({ ...ledgerOf(l), paymentStatus: l.status, openDispute: l.disputed, amountCents: s.amountCents }));
  const total = after.refundedCents + after.pendingCents;
  return {
    preview: { amount_cents: toJsonCents(s.amountCents), left_after_cents: toJsonCents(after.capturedCents - total), decision: decide(total) } satisfies RefundPreview,
    feeReturned: toJsonCents(s.feeRefundCents + s.repaidBackCents + s.coveredBackCents), owed: toJsonCents(s.platformCreditCents),
  };
}
