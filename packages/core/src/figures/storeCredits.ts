// What DJL Order owes a restaurant for credits (M11 §4.3, EC-264), by the store's own calendar month: at the start, added, paid back
// through smaller fees, sent by e-Transfer, and at the end. The same sums are on the finance page and in the statement.
import type { StoreCredits } from "@maple/contracts";
import { withActor } from "@maple/db";
import { toJsonCents } from "@maple/domain";
import type { ClientBase } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { countsTestOrders, timezoneOf, type FiguresDeps } from "./todayFigures.ts";

const LOCAL_MONTH = (column: string) => `to_char(${column} AT TIME ZONE $2, 'YYYY-MM')`;
export interface CreditMonth { readonly used: bigint; readonly opening: bigint; readonly owed: bigint; readonly repaid: bigint; readonly paidOut: bigint; readonly balance: bigint }

export async function creditMonth(tx: ClientBase, storeId: string, tz: string, month: string, testOrders: boolean): Promise<CreditMonth> {
  const { rows } = await tx.query<Record<"opening" | "owed" | "repaid" | "paid_out", string>>(
    `SELECT COALESCE(sum(delta_cents) FILTER (WHERE ${LOCAL_MONTH("created_at")} < $3), 0) AS opening,
       COALESCE(sum(delta_cents) FILTER (WHERE ${LOCAL_MONTH("created_at")} = $3 AND kind IN ('OWED','OWED_UNDONE')), 0) AS owed,
       COALESCE(-sum(delta_cents) FILTER (WHERE ${LOCAL_MONTH("created_at")} = $3 AND kind IN ('REPAID','REPAID_UNDONE')), 0) AS repaid,
       COALESCE(-sum(delta_cents) FILTER (WHERE ${LOCAL_MONTH("created_at")} = $3 AND kind = 'PAID_OUT'), 0) AS paid_out
     FROM store_credit_entries WHERE store_id = $1`, [storeId, tz, month]);
  const used = await tx.query<{ used: string }>(
    `SELECT COALESCE(sum(o.credit_cents), 0) AS used FROM orders o JOIN payments p ON p.order_id = o.id
     WHERE o.store_id = $1 AND ${LOCAL_MONTH("o.placed_at")} = $3 AND (o.livemode OR $4) AND p.amount_captured_cents > 0`, [storeId, tz, month, testOrders]);
  const r = rows[0];
  const [opening, owed, repaid, paidOut] = [BigInt(r?.opening ?? 0), BigInt(r?.owed ?? 0), BigInt(r?.repaid ?? 0), BigInt(r?.paid_out ?? 0)];
  return { used: BigInt(used.rows[0]?.used ?? 0), opening, owed, repaid, paidOut, balance: opening + owed - repaid - paidOut };
}

export async function readStoreCredits(deps: FiguresDeps, actor: MerchantActor, storeId: string, asked?: string): Promise<StoreCredits> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const tz = await timezoneOf(tx, storeId);
    const month = asked ?? (await tx.query<{ m: string }>("SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM') AS m", [deps.clock.now(), tz])).rows[0]?.m ?? "";
    const m = await creditMonth(tx, storeId, tz, month, countsTestOrders(deps.env));
    const paid = await tx.query<{ cents: string; at: Date; note: string | null }>(
      "SELECT -delta_cents AS cents, created_at AS at, note FROM store_credit_entries WHERE store_id = $1 AND kind = 'PAID_OUT' ORDER BY id DESC LIMIT 20", [storeId]);
    return {
      month, used_cents: toJsonCents(m.used), opening_cents: toJsonCents(m.opening), owed_cents: toJsonCents(m.owed), repaid_cents: toJsonCents(m.repaid), paid_out_cents: toJsonCents(m.paidOut),
      balance_cents: toJsonCents(m.balance), payments: paid.rows.map((p) => ({ cents: toJsonCents(BigInt(p.cents)), at: p.at.toISOString(), note: p.note ?? "" })),
    };
  });
}
