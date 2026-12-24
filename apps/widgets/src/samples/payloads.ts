// Made-up tool results in the contract shapes, for tests and the local preview host. No real stores or people.
import type { Cart, CheckoutLink, CompactMenu, FullMenu, OrderStatus, Quote, SearchResult } from "../payloads/index.ts";

const CART_ID = "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a80";
const LINE_ID = "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a81";
const CATEGORY_ID = "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a82";
const CATEGORY_2_ID = "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a83";
export const SAMPLE_TOKEN = "a".repeat(43);

export const sampleSearch: SearchResult = {
  location_label: "Toronto M5V", approximate: true,
  results: [
    {
      store_slug: "maple-noodle-bar", name: "Maple Noodle Bar", cuisines: ["Chinese", "Noodles"], city: "Toronto", distance_km: 1.24,
      open_now: true, closes_at_local: "21:30", pickup_ready_in_min: 15, delivery_available: false, service_fee_cents: 100, price_level: 2,
      badges: ["IN_STORE_PRICES", "UNKNOWN_BADGE"], matched_items: [{ name: "Dan dan noodles", price_cents: 1450 }],
    },
    {
      store_slug: "north-dumpling", name: "North Dumpling <b>House</b>", cuisines: ["Dumplings"], city: "Toronto", distance_km: 3,
      open_now: false, delivery_available: true, service_fee_cents: 100, badges: ["NEW"],
    },
  ],
};

export const sampleCompactMenu: CompactMenu = {
  store: { store_slug: "maple-noodle-bar", name: "Maple Noodle Bar", city: "Toronto", open_now: true, ordering: "OPEN", accepts_pickup: true, accepts_delivery: false, prep_time_minutes: 15, service_fee_cents: 100 },
  categories: [
    {
      category_id: CATEGORY_ID, name: "Noodles", served_now: true, item_count: 2,
      items: [
        { item_key: "dan-dan", name: "Dan dan noodles", price_cents: 1450, available: true, has_required_options: true, short: "Sesame, chili, pork" },
        { item_key: "beef-noodle", name: "Beef noodle soup", price_cents: 1695, available: false, has_required_options: false },
      ],
    },
    {
      category_id: CATEGORY_2_ID, name: "Drinks", served_now: true, item_count: 1,
      items: [{ item_key: "soy-milk", name: "Soy milk", price_cents: 350, available: true, has_required_options: false }],
    },
  ],
  truncated: false,
  allergen_note: "Allergen info is provided by the restaurant and may be incomplete.",
};

const item = (key: string, name: string, price: number, extra: Partial<FullMenu["categories"][number]["items"][number]> = {}) => ({
  stable_key: key, name, description_short: null, description: null, price_cents: price, image_url: null, available: true,
  unavailable_reason: null, has_required_options: false, group_keys: [], dietary_tags: [], allergens: "UNKNOWN" as const,
  spice_level: null, max_qty_per_order: 10, ...extra,
});

export const sampleFullMenu: FullMenu = {
  store: { slug: "maple-noodle-bar", name: "Maple Noodle Bar", city: "Toronto", province: "ON", timezone: "America/Toronto", status: "LIVE", open_now: true, ordering: "OPEN", opens_at: null, accepts_pickup: true, accepts_delivery: false, prep_time_minutes: 15, service_fee_cents: 100 },
  menu_version_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a84",
  categories: [
    {
      category_id: CATEGORY_ID, name: "Noodles", served_now: true,
      items: [
        item("dan-dan", "Dan dan noodles", 1450, { description_short: "Sesame, chili, pork", has_required_options: true, group_keys: ["size", "extras"] }),
        item("beef-noodle", "Beef noodle soup", 1695, { available: false, unavailable_reason: "SOLD_OUT" }),
      ],
    },
    { category_id: CATEGORY_2_ID, name: "Drinks", served_now: true, items: [item("soy-milk", "Soy milk", 350)] },
  ],
  groups: [
    {
      stable_key: "size", name: "Size", min_select: 1, max_select: 1, max_qty_per_option: 1,
      options: [
        { stable_key: "regular", name: "Regular", price_delta_cents: 0, is_default: true, available: true, allergens: "UNKNOWN", nested_group_key: null },
        { stable_key: "large", name: "Large", price_delta_cents: 300, is_default: false, available: true, allergens: "UNKNOWN", nested_group_key: null },
      ],
    },
    {
      stable_key: "extras", name: "Extras", min_select: 0, max_select: 3, max_qty_per_option: 2,
      options: [
        { stable_key: "egg", name: "Soft egg", price_delta_cents: 150, is_default: false, available: true, allergens: "UNKNOWN", nested_group_key: null },
        { stable_key: "bok-choy", name: "Bok choy", price_delta_cents: 100, is_default: false, available: false, allergens: [], nested_group_key: null },
      ],
    },
  ],
  allergen_disclaimer: "catalog.allergens.disclaimer",
};

export const sampleCart: Cart = {
  cart_id: CART_ID, store_slug: "maple-noodle-bar", store_name: "Maple Noodle Bar", status: "OPEN", revision: 3, fulfillment: null, cutlery: false,
  lines: [{
    line_id: LINE_ID, item_key: "dan-dan", name: "Dan dan noodles", quantity: 2,
    options: [{ name: "Large", price_delta_cents: 300 }], line_subtotal_cents: 3500, allergens: { contains: ["SESAME"], not_stated: true }, available: true,
  }],
  subtotal_cents: 3500, item_count: 2, expires_at: "2030-01-01T00:00:00Z", menu_changed_since_added: false, warnings: [],
  next_step_hint: "Call quote_order to get the total with tax and fees.",
};

export const sampleQuote: Quote = {
  quote_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a85", quote_hash: "b".repeat(64), quote_kind: "FINAL", expires_at: "2030-01-01T00:00:00Z",
  lines: [{ name: "Dan dan noodles", quantity: 2, options_text: "Large", amount_cents: 3500 }],
  subtotal_cents: 3500, discount_cents: 0, service_fee_cents: 99, service_fee_payer: "CUSTOMER", delivery_fee_cents: 0, tax_cents: 468,
  tax_label: "HST 13%", tip_cents: 0, total_cents: 4067, currency: "CAD", estimated_ready_at: null,
  price_promise: "Menu prices match the restaurant's in-store prices.", display_text: "Total $40.67",
};

export const sampleCheckout: CheckoutLink = {
  checkout_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a86", checkout_url: "https://maple.test/checkout/chk_123#k=onetime",
  expires_at: "2030-01-01T00:00:00Z", total_cents: 4067, store_name: "Maple Noodle Bar", instructions: "Open the link to pay.",
};

export const sampleOrder: OrderStatus = {
  order_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a87", short_code: "M-4821", store_name: "Maple Noodle Bar", stage: "PREPARING",
  fulfillment: "PICKUP", placed_at: "2026-12-21T17:00:00Z", eta: "2026-12-21T17:20:00Z", pickup_code: "4821", pickup_address: "120 King St W, Toronto, ON M5H 1J9", charged: "AUTHORIZED_HOLD",
  total_cents: 4067, items_summary: "2 × Dan dan noodles", can_cancel: true, test_order: true, support_url: "https://maple.test/help/orders",
};
