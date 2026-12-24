// Finance → payouts (08 §8): what Stripe sent to the bank and what comes next. For the owner: it is the whole business's
// money, not one restaurant's.
import { AppError, type PayoutRow, type StorePayouts } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { countsTestOrders } from "../figures/index.ts";

interface Row { id: string; amount_cents: string; status: PayoutRow["status"]; arrival_on: string | null; created_at: Date }
const toWire = (r: Row): PayoutRow => ({ id: r.id, amount_cents: Number(r.amount_cents), status: r.status, arrival_on: r.arrival_on, created_at: r.created_at.toISOString() });
const ON_ITS_WAY = new Set(["pending", "in_transit"]);

export async function listPayouts(deps: { readonly pool: Pool; readonly clock: Clock; readonly env: string }, actor: MerchantActor, storeId: string): Promise<StorePayouts> {
  requireRole(actor, storeId, "OWNER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const store = (await tx.query<{ merchant_id: string }>("SELECT merchant_id FROM stores WHERE id = $1", [storeId])).rows[0];
    if (!store) throw new AppError("NOT_FOUND", "Store not found");
    const scope = [store.merchant_id, countsTestOrders(deps.env)];
    const { rows } = await tx.query<Row>(
      `SELECT id, amount_cents, status, arrival_on::text, created_at FROM merchant_payouts WHERE merchant_id = $1 AND (livemode OR $2) ORDER BY created_at DESC, id DESC LIMIT 30`, scope);
    const paid = await tx.query("SELECT 1 FROM merchant_payouts WHERE merchant_id = $1 AND (livemode OR $2) AND status = 'paid' AND amount_cents > 0 LIMIT 1", scope);
    const payouts = rows.map(toWire);
    const coming = payouts.filter((p) => ON_ITS_WAY.has(p.status) && p.amount_cents > 0 && p.arrival_on !== null).sort((a, b) => (a.arrival_on ?? "").localeCompare(b.arrival_on ?? ""));
    return { payouts, next: coming[0] ?? null, first_pending: paid.rowCount === 0 };
  });
}
