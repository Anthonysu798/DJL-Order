// Test-only factory for board orders (no real customer data: pickup labels are made up, ids are fixed UUIDs).
import type { BoardOrder } from "@maple/contracts";

export const ORDER_ID = "0193c2a0-0000-7000-8000-000000000001";
export const ITEM_A = "0193c2a0-0000-7000-8000-0000000000a1";
export const ITEM_B = "0193c2a0-0000-7000-8000-0000000000b2";

export function testOrder(over: Partial<BoardOrder> = {}): BoardOrder {
  return {
    order_id: ORDER_ID, store_id: "0193c2a0-0000-7000-8000-00000000f001", short_code: "K7P-2QX", version: 3, status: "PLACED", payment_status: "AUTHORIZED", pos_status: "NONE",
    fulfillment_type: "PICKUP", channel: "CHATGPT", customer_label: "Alex M.",
    items: [
      { order_item_id: ITEM_A, name: "Brown Sugar Boba (L)", quantity: 2, options: ["50% sugar", "Less ice"], option_allergens: ["UNKNOWN", "UNKNOWN"], instructions: null, for_person: null },
      { order_item_id: ITEM_B, name: "Popcorn Chicken", quantity: 1, options: [], option_allergens: [], instructions: "extra spicy please", for_person: null },
    ],
    item_count: 3, kitchen_note: null, allergy_flag: false, cutlery: false, total_cents: 2340, subtotal_cents: 1990,
    placed_at: "2026-12-21T18:24:00.000Z", accept_deadline_at: "2026-12-21T18:27:00.000Z", accepted_at: null, promised_ready_at: null,
    prep_adjustments: 0, cancel_requested: false, test_order: false, delivery: null, messages: 0,
    ...over,
  };
}
