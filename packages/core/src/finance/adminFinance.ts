// The Finance page of the staff console (09 §7, ADM-014): FINANCE and ADMIN. Every sum follows the rules of the restaurants' own
// statement (figures/totals.ts), over all stores, by the day of our books.
import { AppError, type AdminFinance, type FinanceDay, type FinanceDays, type FinanceItem, type FinanceResolution } from "@maple/contracts";
import { allowRoles, assertNotOwnBusiness, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { countsTestOrders, FEE_RETURNED } from "../figures/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { BOOKS_ZONE, booksDay } from "./reconcileFees.ts";

const OPEN_SHOWN = 100;
type Deps = AdminDeps & { readonly env: string };
type Sums = Omit<FinanceDay, "day">;
interface DayRow { day: string; orders: number; sales: string; fee: string; returned: string; couriers: string; credits: string }
interface ItemRow { id: string; day: string; kind: FinanceItem["kind"]; order_id: string | null; code: string | null; ref: string | null; expected: string | null; actual: string | null; at: Date }

const cents = (v: string | null): number | null => (v === null ? null : Number(v)); // sums far below 2^53 cents, for the wire only

/** Money stays in SQL and bigint until it is one finished figure. */
function dayOf(r: DayRow): FinanceDay {
  const left = BigInt(r.fee) - BigInt(r.returned) - BigInt(r.couriers) - BigInt(r.credits);
  return { day: r.day, orders: r.orders, sales_cents: Number(r.sales), fee_cents: Number(r.fee), fee_returned_cents: Number(r.returned), couriers_cents: Number(r.couriers), credits_cents: Number(r.credits), left_cents: Number(left) };
}
const KEYS = ["orders", "sales_cents", "fee_cents", "fee_returned_cents", "couriers_cents", "credits_cents", "left_cents"] as const;
const NOTHING: Sums = { orders: 0, sales_cents: 0, fee_cents: 0, fee_returned_cents: 0, couriers_cents: 0, credits_cents: 0, left_cents: 0 };

export async function readAdminFinance(deps: Deps, actor: AdminActor, period: FinanceDays): Promise<AdminFinance> {
  allowRoles(actor, ["FINANCE", "ADMIN"]);
  const now = deps.clock.now();
  // Noon to noon, so a day of 23 or 25 hours is still one day back.
  const from = booksDay(new Date(booksDay(now).from.getTime() + 12 * 3_600_000 - (Number.parseInt(period, 10) - 1) * 86_400_000)).from;
  const { rows } = await deps.pool.query<DayRow>(
    `SELECT to_char(o.placed_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, count(*)::int AS orders, sum(p.amount_captured_cents - p.amount_refunded_cents)::text AS sales, sum(p.application_fee_cents)::text AS fee,
            sum(${FEE_RETURNED})::text AS returned, sum(o.credit_cents)::text AS credits,
            sum(COALESCE((SELECT sum(d.cost_cents) FROM deliveries d WHERE d.order_id = o.id AND d.billed_to = 'PLATFORM' AND d.provider <> 'MERCHANT'), 0))::text AS couriers
       FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.placed_at >= $1 AND (o.livemode OR $3) AND p.amount_captured_cents > 0 GROUP BY 1 ORDER BY 1 DESC`, [from, BOOKS_ZONE, countsTestOrders(deps.env)]);
  const items = await deps.pool.query<ItemRow>(
    `SELECT i.id, to_char(i.run_date, 'YYYY-MM-DD') AS day, i.kind, i.order_id, o.short_code AS code, i.external_ref AS ref, i.expected_cents::text AS expected, i.actual_cents::text AS actual, i.created_at AS at
       FROM reconciliation_items i LEFT JOIN orders o ON o.id = i.order_id WHERE i.status = 'OPEN' ORDER BY i.run_date, i.created_at LIMIT ${OPEN_SHOWN}`);
  const open = await deps.pool.query<{ n: number }>("SELECT count(*)::int AS n FROM reconciliation_items WHERE status = 'OPEN'");
  const days = rows.map(dayOf);
  return {
    days, total: days.reduce<Sums>((sum, d) => Object.fromEntries(KEYS.map((k) => [k, sum[k] + d[k]])) as Sums, NOTHING), open_count: open.rows[0]?.n ?? 0,
    open: items.rows.map((i) => ({ id: i.id, day: i.day, kind: i.kind, order_id: i.order_id, order_code: i.code, external_ref: i.ref, expected_cents: cents(i.expected), actual_cents: cents(i.actual), found_at: i.at.toISOString() })),
  };
}

/** Closes one difference with the reason a person found. It moves no money. */
export async function resolveFinanceItem(deps: Deps, actor: AdminActor, id: string, r: FinanceResolution): Promise<void> {
  allowRoles(actor, ["FINANCE", "ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  await inSystemTx(deps.pool, async (tx) => {
    const { rows } = await tx.query<{ status: string; kind: string; store_id: string | null; expected: string | null; actual: string | null }>(
      "SELECT i.status, i.kind, o.store_id, i.expected_cents::text AS expected, i.actual_cents::text AS actual FROM reconciliation_items i LEFT JOIN orders o ON o.id = i.order_id WHERE i.id = $1 FOR UPDATE OF i", [id]);
    if (!rows[0]) throw new AppError("NOT_FOUND", "Difference not found");
    if (rows[0].store_id) await assertNotOwnBusiness(tx, actor, rows[0].store_id);
    if (rows[0].status !== "OPEN") throw new AppError("INVALID_TRANSITION", "Somebody already closed this one", { reason: "CLOSED" });
    if (cents(rows[0].expected) !== r.expected_cents || cents(rows[0].actual) !== r.actual_cents) throw new AppError("INVALID_TRANSITION", "The amounts changed. Look again.", { reason: "CHANGED" });
    await tx.query("UPDATE reconciliation_items SET status = 'RESOLVED', resolution_code = $2, resolved_by = $3 WHERE id = $1", [id, r.code, actor.userId]);
    await writeAudit(tx, actor, { action: "finance.resolve", targetKind: "reconciliation_item", targetId: id, before: { status: "OPEN", kind: rows[0].kind }, after: { status: "RESOLVED", code: r.code, expected_cents: r.expected_cents, actual_cents: r.actual_cents }, reason: r.reason, now });
  });
}
