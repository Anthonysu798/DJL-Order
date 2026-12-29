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
  /** What customers gave the food in the last year; null below five ratings. */
  rating: z.strictObject({ average: z.number().min(1).max(5), count: Count }).nullable(),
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
  /** The part of customers' prices that DJL Order paid with credits; not in captured_cents. Absent when there was none. */
  credit_cents: Cents.optional(),
});
export type PeriodFigures = z.infer<typeof PeriodFigures>;

/** What DJL Order owes the restaurant for credits its customers used, in one month of the store's calendar (M11 §4.3). */
export const StoreCredits = z.strictObject({
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
  /** Credits customers used on orders of this month. */
  used_cents: Cents,
  opening_cents: Cents,
  /** Owed for credits our fee didn't cover, less what refunds took back. */
  owed_cents: Cents,
  /** Paid back by taking smaller fees, less what refunds put back. */
  repaid_cents: Cents,
  paid_out_cents: Cents,
  balance_cents: Cents,
  payments: z.array(z.strictObject({ cents: Cents, at: IsoInstant, note: z.string().max(200) })).max(20),
});
export type StoreCredits = z.infer<typeof StoreCredits>;

export const StatementMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const StatementMonths = z.strictObject({
  months: z.array(StatementMonth).max(24),
  /** Months with deliveries the courier company bills the restaurant for, and what those cost above the customers' delivery fees. */
  couriers: z.array(z.strictObject({ month: StatementMonth, deliveries: Count, extra_cents: z.number().int().min(0) })).max(24),
});
export type StatementMonths = z.infer<typeof StatementMonths>;
