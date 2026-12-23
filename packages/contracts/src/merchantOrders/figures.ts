// The restaurant's own figures: Today (specs/08 §3) and Finance periods (08 §8). Money in integer cents, computed by the
// server; amounts are null for a role that may not see them (08 §2). No customer data.
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";

const Count = z.number().int().min(0);
const Cents = z.number().int();

export const TodayFigures = z.strictObject({
  /** This service day so far, and the same weekday last week up to the same time. */
  now: z.strictObject({ orders: Count, food_cents: Cents.nullable(), net_cents: Cents.nullable(), refunds_cents: Cents.nullable(), refunds: Count, accept_seconds: Count.nullable(), accepted: Count, decided: Count }),
  last_week: z.strictObject({ orders: Count, food_cents: Cents.nullable(), net_cents: Cents.nullable(), refunds: Count, accept_seconds: Count.nullable() }),
  /** Orders placed in each store-local hour, from the first order to the current hour. */
  per_hour: z.array(z.strictObject({ hour: z.number().int().min(0).max(23), orders: Count })).max(25),
  last_week_per_hour: z.number().min(0),
  channels: z.strictObject({ chatgpt: Count, claude: Count, web: Count, other: Count }),
  accept_times: z.array(z.strictObject({ code: z.string().max(12), seconds: Count })).max(60),
  top_items: z.array(z.strictObject({ name: z.string().max(120), quantity: Count })).max(5),
  missed: z.array(z.strictObject({ code: z.string().max(12), reason: z.enum(["MISSED", "REJECTED"]), at: IsoInstant })).max(20),
});
export type TodayFigures = z.infer<typeof TodayFigures>;

export const FiguresPeriod = z.enum(["TODAY", "7D", "30D"]);
export type FiguresPeriod = z.infer<typeof FiguresPeriod>;

/** 08 §8: what customers paid and what is left for the restaurant, before the card company's own fee. */
export const PeriodFigures = z.strictObject({
  period: FiguresPeriod, from: IsoInstant, to: IsoInstant, orders: Count,
  food_cents: Cents, tax_cents: Cents, service_fee_cents: Cents, delivery_fee_cents: Cents, tip_cents: Cents,
  captured_cents: Cents, refunded_cents: Cents, platform_fee_cents: Cents, platform_fee_returned_cents: Cents, net_cents: Cents,
});
export type PeriodFigures = z.infer<typeof PeriodFigures>;

export const StatementMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const StatementMonths = z.strictObject({ months: z.array(StatementMonth).max(24) });
export type StatementMonths = z.infer<typeof StatementMonths>;
