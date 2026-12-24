// The monthly DJL Order statement as CSV (09 §7, ADM-015): one row per paid order of the store's calendar month, then the
// totals and, when customers used DJL credits, what DJL Order owed for them. Made from the orders each time, so a later refund shows up in the month its order belongs to.
import { AppError, type StatementMonths } from "@maple/contracts";
import { withActor } from "@maple/db";
import { feeTaxes, taxRulesOf, type Province } from "@maple/domain";
import type { ClientBase } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { ON_OWN_BILL, ownBillOf } from "../payments/index.ts";
import { csvCents, csvText } from "./csv.ts";
import { creditMonth, type CreditMonth } from "./storeCredits.ts";
import { countsTestOrders, timezoneOf, type FiguresDeps } from "./todayFigures.ts";
import { FEE_RETURNED } from "./totals.ts";

export interface StatementDeps extends FiguresDeps { /** DJL Order's own GST/HST number; empty until registered. */ readonly gstHstNumber?: string }

const COLUMNS = ["period", "merchant_legal_name", "merchant_gst_hst", "store", "order_date_local", "short_code", "order_id", "channel", "fulfillment_type",
  "food_subtotal", "service_fee", "service_fee_payer", "service_fee_tax", "delivery_fee", "delivery_tax", "courier_tip", "application_fee_total",
  "application_fee_refunded", "platform_credit", "djl_credit_used", "djl_credit_owed", "djl_credit_repaid", "courier_billed_to", "courier_extra", "maple_gst_hst_number"] as const;
const LOCAL_MONTH = "to_char(o.placed_at AT TIME ZONE $2, 'YYYY-MM')";

interface Row {
  id: string; short_code: string; day: string; channel: string; fulfillment_type: string; food: string; service_fee: string; payer: string;
  delivery_fee: string; tip: string; fee: string; fee_returned: string; credit: string; legal_name: string; gst: string | null; store: string; province: string; tax_rules: string; used: string; owed: string; repaid: string; courier: "RESTAURANT" | "DJL_ORDER" | null; extra: string;
}

async function paidOrders(tx: ClientBase, storeId: string, tz: string, month: string, testOrders: boolean): Promise<Row[]> {
  const { rows } = await tx.query<Row>(
    `SELECT o.id, o.short_code, to_char(o.placed_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, o.channel, o.fulfillment_type, o.subtotal_cents - o.discount_cents AS food,
       o.service_fee_cents AS service_fee, q.service_fee_payer AS payer, q.tax_rules_version AS tax_rules, o.delivery_fee_cents AS delivery_fee, o.tip_cents AS tip, p.application_fee_cents AS fee,
       ${FEE_RETURNED} AS fee_returned,
       COALESCE((SELECT sum(r.platform_credit_cents) FROM refunds r WHERE r.payment_id = p.id AND r.status = 'SUCCEEDED'), 0) AS credit,
       o.credit_cents AS used,
       COALESCE((SELECT sum(e.delta_cents) FROM store_credit_entries e WHERE e.order_id = o.id AND e.kind IN ('OWED','OWED_UNDONE')), 0) AS owed,
       COALESCE((SELECT -sum(e.delta_cents) FROM store_credit_entries e WHERE e.order_id = o.id AND e.kind IN ('REPAID','REPAID_UNDONE')), 0) AS repaid,
       CASE WHEN bill.company IS NOT NULL THEN 'RESTAURANT' WHEN EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id AND d.provider <> 'MERCHANT' AND d.provider_delivery_id IS NOT NULL) THEN 'DJL_ORDER' END AS courier,
       COALESCE(bill.extra, '0') AS extra,
       m.legal_name, m.gst_hst_number AS gst, s.name AS store, s.province
     FROM orders o JOIN payments p ON p.order_id = o.id JOIN quotes q ON q.id = o.quote_id JOIN stores s ON s.id = o.store_id JOIN merchants m ON m.id = o.merchant_id LEFT JOIN LATERAL (${ownBillOf("o.id")}) bill ON true
     WHERE o.store_id = $1 AND ${LOCAL_MONTH} = $3 AND (o.livemode OR $4) AND p.amount_captured_cents > 0
     ORDER BY o.placed_at, o.id LIMIT 100000`, [storeId, tz, month, testOrders]);
  return rows;
}

/** Under the totals, by the day the money moved: a debt from last month that was paid back in this one is here, not above. */
function creditLines(c: CreditMonth, month: string): string[] {
  if ([c.used, c.opening, c.owed, c.repaid, c.paidOut].every((x) => x === 0n)) return [];
  const line = (label: string, cents: bigint) => COLUMNS.map((k) => (k === "period" ? month : k === "merchant_legal_name" ? label : k === "djl_credit_owed" ? csvCents(cents) : "")).join(",");
  return [line("DJL CREDITS OWED AT START", c.opening), line("DJL CREDITS ADDED", c.owed), line("DJL CREDITS REPAID BY SMALLER FEES", -c.repaid), line("DJL CREDITS PAID BY E-TRANSFER", -c.paidOut), line("DJL CREDITS OWED AT END", c.balance)];
}

function toCsv(rows: readonly Row[], month: string, mapleNumber: string, credits: CreditMonth): string {
  const sums = new Array<bigint>(12).fill(0n);
  const lines = rows.map((r) => {
    const tax = feeTaxes({ province: r.province as Province, rules: taxRulesOf(r.tax_rules), serviceFeeCents: BigInt(r.service_fee), deliveryFeeCents: BigInt(r.delivery_fee) });
    const money = [BigInt(r.food), BigInt(r.service_fee), tax.service, BigInt(r.delivery_fee), tax.delivery, BigInt(r.tip), BigInt(r.fee), BigInt(r.fee_returned), BigInt(r.credit), BigInt(r.used), BigInt(r.owed), BigInt(r.repaid)];
    money.forEach((v, i) => { sums[i] = (sums[i] ?? 0n) + v; });
    const m = money.map(csvCents);
    return [month, r.legal_name, r.gst ?? "", r.store, r.day, r.short_code, r.id, r.channel, r.fulfillment_type].map(csvText)
      .concat([m[0], m[1], r.payer, ...m.slice(2)].map((x) => x ?? ""), [r.courier ?? "", csvCents(BigInt(r.extra)), csvText(mapleNumber)]).join(",");
  });
  const extra = rows.reduce((sum, r) => sum + BigInt(r.extra), 0n);
  const s = Array.from({ length: 12 }, (_, i) => csvCents(sums[i] ?? 0n));
  const totals = [month, "TOTAL", "", "", "", "", "", "", "", s[0], s[1], "", ...s.slice(2), "", csvCents(extra), ""].join(",");
  return `\uFEFF${[COLUMNS.join(","), ...lines, totals, ...creditLines(credits, month)].join("\r\n")}\r\n`;
}

export async function readStatement(deps: StatementDeps, actor: MerchantActor, storeId: string, month: string): Promise<{ csv: string; orders: number }> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const tz = await timezoneOf(tx, storeId);
    const rows = await paidOrders(tx, storeId, tz, month, countsTestOrders(deps.env));
    if (rows.length === 0) throw new AppError("NOT_FOUND", "No paid orders in that month");
    return { csv: toCsv(rows, month, deps.gstHstNumber ?? "", await creditMonth(tx, storeId, tz, month, countsTestOrders(deps.env))), orders: rows.length };
  });
}

/** Months that have a statement, newest first (the current month is a statement so far). */
export async function listStatementMonths(deps: FiguresDeps, actor: MerchantActor, storeId: string): Promise<StatementMonths> {
  requireRole(actor, storeId, "MANAGER");
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const { rows } = await tx.query<{ month: string }>(
      `SELECT DISTINCT ${LOCAL_MONTH} AS month FROM orders o JOIN payments p ON p.order_id = o.id
       WHERE o.store_id = $1 AND (o.livemode OR $3) AND p.amount_captured_cents > 0 ORDER BY month DESC LIMIT 24`, [storeId, await timezoneOf(tx, storeId), countsTestOrders(deps.env)]);
    const own = await tx.query<{ month: string; deliveries: number; extra: string }>(
      `SELECT ${LOCAL_MONTH} AS month, count(*)::int AS deliveries, sum(d.restaurant_extra_cents)::text AS extra FROM orders o JOIN payments p ON p.order_id = o.id JOIN deliveries d ON d.order_id = o.id
       WHERE o.store_id = $1 AND (o.livemode OR $3) AND p.amount_captured_cents > 0 AND ${ON_OWN_BILL} GROUP BY 1`, [storeId, await timezoneOf(tx, storeId), countsTestOrders(deps.env)]);
    const months = rows.map((r) => r.month);
    return { months, couriers: own.rows.filter((r) => months.includes(r.month)).map((r) => ({ month: r.month, deliveries: r.deliveries, extra_cents: Number(r.extra) })) };
  });
}
