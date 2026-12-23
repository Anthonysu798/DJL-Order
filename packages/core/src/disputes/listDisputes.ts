// The store's disputed charges, the ones still waiting for an answer first. Stripe's own words become ours here; a word
// we don't know yet reads as "under review", never as won or lost.
import type { DisputeReason, DisputeStatus, StoreDispute, StoreDisputes } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Pool, PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";

export interface DisputesDeps { readonly pool: Pool }

const STATUS: Readonly<Record<string, DisputeStatus>> = {
  needs_response: "NEEDS_RESPONSE", warning_needs_response: "NEEDS_RESPONSE", appeal_needs_response: "NEEDS_RESPONSE",
  won: "WON", lost: "LOST", warning_closed: "CLOSED", prevented: "CLOSED",
};
const REASON: Readonly<Record<string, DisputeReason>> = {
  fraudulent: "FRAUDULENT", product_not_received: "NOT_RECEIVED", product_unacceptable: "NOT_AS_DESCRIBED", duplicate: "DUPLICATE",
  credit_not_processed: "REFUND_MISSING", unrecognized: "UNRECOGNIZED",
};

interface Row { order_id: string; short_code: string; amount: number; status: string; reason: string | null; opened: Date; due: Date | null }

const view = (r: Row): StoreDispute => {
  const status = STATUS[r.status] ?? "UNDER_REVIEW";
  return {
    order_id: r.order_id, short_code: r.short_code, amount_cents: r.amount, status, reason: REASON[r.reason ?? ""] ?? "OTHER", opened_at: r.opened.toISOString(),
    respond_by: status === "NEEDS_RESPONSE" ? r.due?.toISOString() ?? null : null,
  };
};

/** Newest first; `orderId` narrows it to one order. The store must be one the role was checked for. */
export async function disputesOf(tx: PoolClient, storeId: string, orderId: string | null): Promise<StoreDispute[]> {
  const { rows } = await tx.query<Row>(
    // int4: order amounts are far below 2^31 cents, so the wire number is exact (AGENTS §5)
    `SELECT d.order_id, o.short_code, d.amount_cents::int AS amount, d.status, d.reason, d.created_at AS opened, d.evidence_due_by AS due
       FROM disputes d JOIN orders o ON o.id = d.order_id WHERE o.store_id = $1 AND ($2::uuid IS NULL OR o.id = $2) ORDER BY d.created_at DESC, d.id LIMIT 100`, [storeId, orderId]);
  return rows.map(view);
}

export async function listDisputes(deps: DisputesDeps, actor: MerchantActor, storeId: string): Promise<StoreDisputes> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const all = await disputesOf(tx, storeId, null);
    const waiting = (d: StoreDispute) => d.status === "NEEDS_RESPONSE";
    return { disputes: [...all.filter(waiting), ...all.filter((d) => !waiting(d))] };
  });
}
