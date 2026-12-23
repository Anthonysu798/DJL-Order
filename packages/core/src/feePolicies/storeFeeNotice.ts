// The dashboard banner about a coming fee change (09 §6). Only what the restaurant was told by email.
import type { StoreFeeNotice } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Pool } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";

export async function readStoreFeeNotice(deps: { readonly pool: Pool; readonly clock: { now(): Date } }, actor: MerchantActor, storeId: string): Promise<StoreFeeNotice> {
  requireRole(actor, storeId, "MANAGER");
  const { rows } = await withActor(deps.pool, merchantDbContext(actor), (tx) => tx.query<{ payer: "CUSTOMER" | "MERCHANT" | "NONE"; amount_cents: string; effective_from: Date; effective_to: Date | null }>(
    "SELECT payer, amount_cents, effective_from, effective_to FROM store_fee_notice($1, $2)", [storeId, deps.clock.now()]));
  const r = rows[0];
  return { change: r ? { payer: r.payer, amount_cents: Number.parseInt(r.amount_cents, 10), effective_from: r.effective_from.toISOString(), effective_to: r.effective_to?.toISOString() ?? null } : null };
}
