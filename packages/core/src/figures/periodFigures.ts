// Finance: today, 7 days, 30 days (08 §8). MANAGER may look, OWNER acts (08 §2).
import type { FiguresPeriod, PeriodFigures } from "@maple/contracts";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import { serviceDay } from "../payments/index.ts";
import { countsTestOrders, timezoneOf, type FiguresDeps } from "./todayFigures.ts";
import { netOf, readTotals } from "./totals.ts";

const DAYS: Readonly<Record<FiguresPeriod, number>> = { TODAY: 1, "7D": 7, "30D": 30 };

export async function readPeriodFigures(deps: FiguresDeps, actor: MerchantActor, storeId: string, period: FiguresPeriod): Promise<PeriodFigures> {
  requireRole(actor, storeId, "MANAGER");
  const now = deps.clock.now();
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const tz = await timezoneOf(tx, storeId);
    // Whole service days in the store's own zone, today included: step back by date, not by 24-hour blocks (DST).
    const from = serviceDay(new Date(now.getTime() - (DAYS[period] - 1) * 86_400_000), tz)[0];
    const t = await readTotals(tx, { storeId, from, to: new Date(now.getTime() + 1), testOrders: countsTestOrders(deps.env) });
    return {
      period, from: from.toISOString(), to: now.toISOString(), orders: t.paidOrders, food_cents: Number(t.food), tax_cents: Number(t.tax),
      service_fee_cents: Number(t.serviceFee), delivery_fee_cents: Number(t.deliveryFee), tip_cents: Number(t.tip), captured_cents: Number(t.captured),
      refunded_cents: Number(t.refunded), platform_fee_cents: Number(t.fee), platform_fee_returned_cents: Number(t.feeReturned), net_cents: Number(netOf(t)), ...(t.credit > 0n ? { credit_cents: Number(t.credit) } : {}),
    };
  });
}
