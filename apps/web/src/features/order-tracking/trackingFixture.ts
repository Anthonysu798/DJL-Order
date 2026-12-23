// Test-only status fixture (shape of OrderStatusOutput). Not exported from the feature's index.
import type { TrackedOrder } from "./trackingModel.ts";

export const ORDER_ID = "0192f0aa-1111-7000-8000-000000000001";

export function trackedOrder(over: Partial<TrackedOrder> = {}): TrackedOrder {
  return {
    order_id: ORDER_ID, short_code: "K7P-2QX", store_name: "Chatime Yonge", stage: "WAITING_FOR_RESTAURANT", fulfillment: "PICKUP",
    placed_at: "2026-12-21T18:20:00.000Z", eta: "2026-12-21T18:42:00.000Z", charged: "AUTHORIZED_HOLD", total_cents: 5723,
    items_summary: "2× Taro Milk Tea, 1× Popcorn Chicken", can_cancel: true, test_order: false,
    support_url: `https://maple.test/help/orders/${ORDER_ID}`, ...over,
  };
}
