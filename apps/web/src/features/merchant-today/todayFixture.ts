// A busy day and an empty day for the Today tests: money in integer cents, as the server sends it.
import type { TodayFigures } from "@maple/contracts";

export const EMPTY_DAY: TodayFigures = {
  now: { orders: 0, food_cents: 0, net_cents: 0, refunds_cents: 0, refunds: 0, accept_seconds: null, accepted: 0, decided: 0 },
  last_week: { orders: 0, food_cents: 0, net_cents: 0, refunds: 0, accept_seconds: null },
  per_hour: [], last_week_per_hour: 0, channels: { chatgpt: 0, claude: 0, web: 0, other: 0 }, accept_times: [], top_items: [], missed: [], rating: null,
};

export const BUSY_DAY: TodayFigures = {
  now: { orders: 42, food_cents: 51240, net_cents: 47115, refunds_cents: 1250, refunds: 1, accept_seconds: 48, accepted: 40, decided: 42 },
  last_week: { orders: 35, food_cents: 44000, net_cents: 40100, refunds: 0, accept_seconds: 60 },
  per_hour: [10, 11, 12, 13, 14, 15, 16, 17].map((hour, i) => ({ hour, orders: [2, 4, 9, 8, 3, 2, 6, 8][i] ?? 0 })),
  rating: { average: 4.6, count: 23 }, last_week_per_hour: 5, channels: { chatgpt: 18, claude: 14, web: 9, other: 1 },
  accept_times: [{ code: "A7K2", seconds: 31 }, { code: "B4M9", seconds: 52 }, { code: "C1P6", seconds: 140 }],
  top_items: [{ name: "Classic Milk Tea", quantity: 23 }, { name: "Brown Sugar Boba", quantity: 17 }, { name: "Mango Green Tea", quantity: 9 }],
  missed: [{ code: "D8Q3", reason: "MISSED", at: "2026-12-24T17:12:00.000Z" }, { code: "E2R5", reason: "REJECTED", at: "2026-12-24T18:40:00.000Z" }],
};

/** What STAFF is sent: every amount is null (specs/08 §2). */
export const BUSY_DAY_STAFF: TodayFigures = {
  ...BUSY_DAY,
  now: { ...BUSY_DAY.now, food_cents: null, net_cents: null, refunds_cents: null },
  last_week: { ...BUSY_DAY.last_week, food_cents: null, net_cents: null },
};
