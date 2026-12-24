// Writes a refund inside the caller's transaction (04 §7.2 steps 1–3). The payment row is locked first, so everything
// already refunded, on its way or promised is counted before a new one is added (invariant 5), and role limits see the
// whole order rather than one request. An approved refund queues its provider call; one that needs a second person waits.
import { AppError } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import {
  allocateRefund, cashForDishes, cashShare, deriveRefundDimension, DomainError, lineValue, refundableQuantity, reserveRefund, returnFee, valueOfPicks, type CourierBilledTo, type ChargedParts, type FeeReturn, type LinePick, type PaymentStatus,
  type RefundableLine, type RefundLedger, type RefundResponsibility,
} from "@maple/domain";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { addOrderEvent, type EventActor } from "./systemDeps.ts";

export type RefundReason = "MISSING_ITEM" | "WRONG_ITEM" | "QUALITY" | "LATE" | "NOT_DELIVERED" | "CANCELED_AFTER_CAPTURE" | "DUPLICATE" | "GOODWILL" | "OTHER";
/** What the customer paid to have it brought. */
export interface DeliveryPart { readonly feeCents: bigint; readonly taxCents: bigint; readonly tipCents: bigint }
/** Chosen items, the delivery, or an amount. */
export type RefundWant = { readonly lines: readonly LinePick[] } | { readonly delivery: DeliveryPart } | { readonly amountCents: bigint };

export interface LedgerRow {
  payment_id: string; status: PaymentStatus; captured: string; refunded: string; pending: string; application_fee_cents: string; fee_returned: string;
  subtotal_cents: string; tax_cents: string; service_fee_cents: string; delivery_fee_cents: string; tip_cents: string; disputed: boolean; waiting: boolean;
  /** Whose account the courier was booked on, fixed in the order's quote (M11 §4.6). */
  billed_to: CourierBilledTo;
  /** DJL Order's part of the price (M11 §4.3): never charged to the card, so never refundable. */
  credit_cents: number;
  /** What this order's fee repaid to the restaurant, and how much of that its refunds put back (EC-265). */
  repaid: string; repaid_undone: string;
  /** Our fee before the credit, and how much of the part the credit paid for its refunds gave back (04 §7.3). */
  full_fee: string; covered_back: string;
}

/** `disputed` includes a lost dispute: the bank already paid the customer back, so a refund would pay twice (EC-162). */
export async function lockLedger(tx: PoolClient, orderId: string): Promise<LedgerRow | null> {
  const locked = await tx.query("SELECT id FROM payments WHERE order_id = $1 FOR UPDATE", [orderId]); // sums below read after the lock
  if (!locked.rowCount) return null;
  const { rows } = await tx.query<LedgerRow>(
    `SELECT p.id AS payment_id, p.status, p.amount_captured_cents AS captured, p.amount_refunded_cents AS refunded, p.application_fee_cents,
       COALESCE((SELECT sum(amount_cents) FROM refunds r WHERE r.payment_id = p.id AND r.status IN ('APPROVED','SUBMITTED','UNKNOWN')), 0) AS pending,
       COALESCE((SELECT sum(refund_application_fee_cents) FROM refunds r WHERE r.payment_id = p.id
         AND r.status IN ('APPROVED','SUBMITTED','UNKNOWN','SUCCEEDED')), 0) AS fee_returned,
       o.subtotal_cents, o.tax_cents, o.service_fee_cents, o.delivery_fee_cents, o.tip_cents,
       EXISTS (SELECT 1 FROM disputes d WHERE d.payment_id = p.id AND d.status NOT IN ('won','warning_closed')) AS disputed,
       EXISTS (SELECT 1 FROM refunds r WHERE r.payment_id = p.id AND r.status = 'REQUESTED') AS waiting,
       COALESCE(q.body->'delivery'->>'billed_to', 'PLATFORM') AS billed_to, o.credit_cents,
       COALESCE((SELECT -sum(e.delta_cents) FROM store_credit_entries e WHERE e.order_id = o.id AND e.kind = 'REPAID'), 0) AS repaid,
       COALESCE((SELECT sum((r.allocation->>'repaid_undone_cents')::bigint) FROM refunds r WHERE r.payment_id = p.id
         AND r.status IN ('APPROVED','SUBMITTED','UNKNOWN','SUCCEEDED')), 0) AS repaid_undone,
       COALESCE((SELECT sum((r.allocation->>'fee_covered_cents')::bigint) FROM refunds r WHERE r.payment_id = p.id
         AND r.status IN ('APPROVED','SUBMITTED','UNKNOWN','SUCCEEDED')), 0) AS covered_back,
       COALESCE(q.application_fee_cents + q.credit_cents - COALESCE((q.body->>'credit_owed_cents')::int, 0), 0) AS full_fee
     FROM payments p JOIN orders o ON o.id = p.order_id LEFT JOIN quotes q ON q.id = o.quote_id WHERE p.order_id = $1`, [orderId]);
  return rows[0] ?? null;
}

export const ledgerOf = (l: LedgerRow): RefundLedger =>
  ({ capturedCents: BigInt(l.captured), refundedCents: BigInt(l.refunded), pendingCents: BigInt(l.pending) });

/** What can still be refunded: captured, less refunded, less on its way. */
export const leftToRefund = (l: LedgerRow): bigint => BigInt(l.captured) - BigInt(l.refunded) - BigInt(l.pending);

export async function refundableLines(tx: PoolClient, orderId: string): Promise<Array<RefundableLine & { readonly name: string }>> {
  const { rows } = await tx.query<{ id: string; name: string; quantity: number; subtotal: string; tax: string; removed: number; refunded: number }>(
    `SELECT i.id, i.name, i.quantity, i.line_subtotal_cents AS subtotal, i.line_tax_cents AS tax, COALESCE(m.quantity, 0) AS removed,
       COALESCE((SELECT sum((x ->> 'quantity')::int) FROM refunds r, jsonb_array_elements(r.lines) x
         WHERE r.order_id = i.order_id AND r.status NOT IN ('FAILED','REJECTED') AND x ->> 'order_item_id' = i.id::text), 0)::int AS refunded
     FROM order_items i LEFT JOIN order_item_removals m ON m.order_item_id = i.id WHERE i.order_id = $1 ORDER BY i.id`, [orderId]);
  return rows.map((r) => ({ orderItemId: r.id, name: r.name, quantity: r.quantity, subtotalCents: BigInt(r.subtotal), taxCents: BigInt(r.tax), removed: r.removed, refunded: r.refunded }));
}

/** Domain refusals → the public codes. */
export function refusals<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    if (error.code === "REFUND_EXCEEDS_CAPTURED") throw new AppError("REFUND_EXCEEDS_CAPTURED", "That is more than is left to refund on this order", { ...error.details });
    throw new AppError("REFUND_NOT_ALLOWED", error.message, { ...error.details });
  }
}

interface Split { amountCents: bigint; allocation: Record<string, string>; feeRefundCents: bigint; platformCreditCents: bigint; repaidBackCents: bigint; coveredBackCents: bigint }

/** Who gives back what of our fee (04 §7.1), whether the restaurant paid it in cash, as a repayment or through a credit. */
export function feeShareOf(l: LedgerRow, responsibility: RefundResponsibility, amountCents: bigint): FeeReturn {
  const [credit, fullFee] = [BigInt(l.credit_cents), BigInt(l.full_fee)];
  return returnFee({
    responsibility, courierBilledTo: l.billed_to, amountCents, capturedCents: BigInt(l.captured), creditCents: credit,
    charged: { cents: BigInt(l.application_fee_cents), backCents: BigInt(l.fee_returned) }, repaid: { cents: BigInt(l.repaid), backCents: BigInt(l.repaid_undone) },
    covered: { cents: credit < fullFee ? credit : fullFee, backCents: BigInt(l.covered_back) },
  });
}

/** For the allocation of the refund's row: what is written on our debt once the money went back. */
export const debtParts = (s: Pick<FeeReturn, "repaidBackCents" | "coveredBackCents">): Record<string, string> => ({
  ...(s.repaidBackCents > 0n ? { repaid_undone_cents: s.repaidBackCents.toString() } : {}), ...(s.coveredBackCents > 0n ? { fee_covered_cents: s.coveredBackCents.toString() } : {}),
});

/** Non-null when these picks are the last dishes of the order: they carry the cents that rounding left behind (04 §7.3). */
async function lastDishes(tx: PoolClient, orderId: string, lines: readonly RefundableLine[], picks: readonly LinePick[]): Promise<{ allDishes: ChargedParts; returnedCents: bigint } | null> {
  if (lines.some((l) => refundableQuantity(l) > (picks.find((p) => p.orderItemId === l.orderItemId)?.quantity ?? 0))) return null;
  const allDishes = lines.filter((l) => l.quantity > l.removed).map((l) => lineValue({ ...l, refunded: 0 }, l.quantity - l.removed))
    .reduce<ChargedParts>((a, v) => ({ ...a, foodCents: a.foodCents + v.foodCents, taxCents: a.taxCents + v.taxCents }), NOTHING);
  const { rows } = await tx.query<{ cents: string }>("SELECT COALESCE(sum(amount_cents), 0) AS cents FROM refunds WHERE order_id = $1 AND status NOT IN ('FAILED','REJECTED') AND jsonb_array_length(lines) > 0", [orderId]);
  return { allDishes, returnedCents: BigInt(rows[0]?.cents ?? 0) };
}
const NOTHING: ChargedParts = { foodCents: 0n, taxCents: 0n, serviceFeeCents: 0n, deliveryFeeCents: 0n, tipCents: 0n };

/** What chosen parts of the order are worth in the customer's own money. */
export const inCash = (l: LedgerRow, value: ChargedParts): ChargedParts => cashShare(value, { capturedCents: BigInt(l.captured), creditCents: BigInt(l.credit_cents) });

async function allocationOf(tx: PoolClient, orderId: string, l: LedgerRow, want: RefundWant): Promise<ChargedParts> {
  if ("lines" in want) {
    const lines = await refundableLines(tx, orderId);
    const picked = { ...NOTHING, ...refusals(() => valueOfPicks(lines, want.lines)) };
    return l.credit_cents > 0 ? cashForDishes(picked, { capturedCents: BigInt(l.captured), creditCents: BigInt(l.credit_cents) }, await lastDishes(tx, orderId, lines, want.lines)) : picked;
  }
  if ("delivery" in want) return inCash(l, { ...NOTHING, deliveryFeeCents: want.delivery.feeCents, taxCents: want.delivery.taxCents, tipCents: want.delivery.tipCents });
  return refusals(() => allocateRefund(want.amountCents, {
    foodCents: BigInt(l.subtotal_cents), taxCents: BigInt(l.tax_cents), serviceFeeCents: BigInt(l.service_fee_cents),
    deliveryFeeCents: BigInt(l.delivery_fee_cents), tipCents: BigInt(l.tip_cents),
  }, BigInt(l.captured)));
}

export async function splitRefund(tx: PoolClient, orderId: string, l: LedgerRow, want: RefundWant, responsibility: RefundResponsibility): Promise<Split> {
  // Before any sum: with nothing captured every amount is "too much", which hides the real reason (void it instead).
  if (l.status !== "CAPTURED") throw new AppError("REFUND_NOT_ALLOWED", "This order has not been charged, so there is nothing to refund");
  const a = await allocationOf(tx, orderId, l, want);
  const amountCents = a.foodCents + a.taxCents + a.serviceFeeCents + a.deliveryFeeCents + a.tipCents;
  // The delivery alone (the customer collects it): on the restaurant's own courier account that money was never in our fee,
  // and our fee for the order was earned.
  const delivery = "delivery" in want && l.billed_to === "RESTAURANT";
  const share = feeShareOf(l, delivery ? "RESTAURANT" : responsibility, amountCents);
  return {
    amountCents, ...share,
    allocation: {
      food_cents: a.foodCents.toString(), tax_cents: a.taxCents.toString(), service_fee_cents: a.serviceFeeCents.toString(),
      delivery_fee_cents: a.deliveryFeeCents.toString(), tip_cents: a.tipCents.toString(),
      ...debtParts(share),
    },
  };
}

export interface NewRefund {
  readonly orderId: string;
  readonly want: RefundWant;
  readonly reason: RefundReason;
  readonly responsibility: RefundResponsibility;
  readonly requestedBy: { readonly kind: "MERCHANT" | "SUPPORT" | "SYSTEM"; readonly id: string | null };
  readonly actor?: EventActor;
}

export interface CreatedRefund { readonly refundId: string; readonly amountCents: bigint; readonly waiting: boolean }

/** `decide` gets everything refunded on the order including this one: "NOW", "WAIT" for a second person, or it throws. */
export async function createRefund(tx: PoolClient, now: Date, input: NewRefund, decide: (orderTotalCents: bigint) => "NOW" | "WAIT"): Promise<CreatedRefund> {
  const l = await lockLedger(tx, input.orderId);
  if (!l) throw new AppError("NOT_FOUND", "Order not found");
  const s = await splitRefund(tx, input.orderId, l, input.want, input.responsibility);
  const after = refusals(() => reserveRefund({ ...ledgerOf(l), paymentStatus: l.status, openDispute: l.disputed, amountCents: s.amountCents }));
  const waiting = decide(after.refundedCents + after.pendingCents) === "WAIT";
  if (waiting && l.waiting) throw new AppError("INVALID_TRANSITION", "Another refund on this order is waiting for approval", { reason: "APPROVAL_WAITING" });
  const refundId = uuidv7(now.getTime());
  const lines = "lines" in input.want ? input.want.lines.map((p) => ({ order_item_id: p.orderItemId, quantity: p.quantity })) : [];
  await tx.query(
    `INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, refund_application_fee_cents, platform_credit_cents, responsibility, lines, reason,
       requested_by_kind, requested_by_id, status, effect_key, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [refundId, l.payment_id, input.orderId, s.amountCents, JSON.stringify(s.allocation), s.feeRefundCents, s.platformCreditCents, input.responsibility,
      JSON.stringify(lines), input.reason, input.requestedBy.kind, input.requestedBy.id, waiting ? "REQUESTED" : "APPROVED", `refund:${refundId}`, now]);
  await addOrderEvent(tx, {
    orderId: input.orderId, type: waiting ? "refund.waiting" : "refund.requested", dimension: "REFUND", to: waiting ? "WAITING" : "PENDING", now,
    data: { refund_id: refundId, amount_cents: s.amountCents.toString(), reason: input.reason }, ...(input.actor ? { actor: input.actor } : {}),
  });
  if (waiting) await tx.query("UPDATE orders SET version = version + 1 WHERE id = $1", [input.orderId]); // an open screen reloads before acting
  else await sendApproved(tx, { id: refundId, orderId: input.orderId, dimension: deriveRefundDimension(after), now });
  return { refundId, amountCents: s.amountCents, waiting };
}

/** Marks the order and queues the provider call. The row is already APPROVED. */
export async function sendApproved(tx: PoolClient, r: { id: string; orderId: string; dimension: string; now: Date }): Promise<void> {
  await tx.query("UPDATE orders SET refund_status = $2, version = version + 1 WHERE id = $1", [r.orderId, r.dimension]);
  await enqueueEffect(tx, { topic: "payment.refund", aggregateId: r.orderId, effectKey: `refund:${r.id}`, payload: { refund_id: r.id }, availableAt: r.now });
}
