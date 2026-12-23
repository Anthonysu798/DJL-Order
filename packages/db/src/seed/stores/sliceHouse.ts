// `slice-house-queen` (specs/12 §2): POS = MOCK, nested modifiers (combo → choose drink), max order $300, min $15.
import type { ClientBase } from "pg";
import type { SeedStore } from "../storeWriter.ts";
import { seedId } from "../seedIds.ts";

const BASE = 3000;

export const SLICE_HOUSE: SeedStore = {
  base: BASE,
  merchant: { id: seedId(BASE), legalName: "Queen Street Slice Co.", name: "Slice House", gst: "345678912RT0001", email: "owner@slicehouse.test", phone: "+14165550120" },
  slug: "slice-house-queen", name: "Slice House Queen West", description: "Neapolitan-style pies and slices.",
  phone: "+14165550121", address: "620 Queen St W", city: "Toronto", province: "ON", postal: "M6J 1E4", lng: -79.405, lat: 43.647,
  cuisines: ["pizza", "italian"], priceLevel: 2, status: "LIVE", orderSource: "POS", minOrderCents: 1500, maxOrderCents: 30000,
  delivery: true, hours: [{ opens: "11:00", closes: "23:00" }], zones: [{ mode: "PLATFORM_COURIER_API", radiusM: 4000 }],
  menu: {
    groups: [
      { key: "pizza_size", name: "Size", min: 1, max: 1, options: [
        { key: "12in", name: "12 inch", isDefault: true }, { key: "16in", name: "16 inch", delta: 600 }] },
      { key: "toppings", name: "Extra toppings", min: 0, max: 5, maxPerOption: 2, options: [
        { key: "mushroom", name: "Mushrooms", delta: 200 }, { key: "pepperoni", name: "Pepperoni", delta: 250 },
        { key: "olives", name: "Olives", delta: 200 }, { key: "basil", name: "Fresh basil", delta: 100 }] },
      { key: "drink", name: "Choose a drink", min: 1, max: 1, options: [
        { key: "cola", name: "Cola", isDefault: true }, { key: "lemon_soda", name: "Lemon soda" }, { key: "water", name: "Sparkling water" }] },
      { key: "combo", name: "Make it a combo", min: 0, max: 1, options: [{ key: "combo_drink", name: "Add a drink", delta: 250, nested: "drink" }] },
    ],
    categories: [
      { key: "pies", name: "Pizzas", items: [
        { key: "margherita", name: "Margherita", cents: 1800, groups: ["pizza_size", "toppings", "combo"], allergens: ["MILK", "WHEAT_GLUTEN"], dietary: ["VEGETARIAN"], popular: 1 },
        { key: "pepperoni", name: "Pepperoni", cents: 2000, groups: ["pizza_size", "toppings", "combo"], allergens: ["MILK", "WHEAT_GLUTEN"], popular: 2 },
        { key: "funghi", name: "Funghi", cents: 2000, groups: ["pizza_size", "toppings", "combo"], allergens: ["MILK", "WHEAT_GLUTEN"], dietary: ["VEGETARIAN"] },
        { key: "diavola", name: "Diavola", cents: 2200, groups: ["pizza_size", "toppings", "combo"], allergens: ["MILK", "WHEAT_GLUTEN"], spice: 2 },
      ] },
      { key: "slices", name: "Slices", items: [
        { key: "cheese_slice", name: "Cheese slice", cents: 450, groups: ["combo"], allergens: ["MILK", "WHEAT_GLUTEN"] },
        { key: "pep_slice", name: "Pepperoni slice", cents: 500, groups: ["combo"], allergens: ["MILK", "WHEAT_GLUTEN"] },
      ] },
      { key: "drinks", name: "Drinks", items: [
        { key: "cola_can", name: "Cola", cents: 250, tax: "BEVERAGE", allergens: [] },
        { key: "lemon_soda_can", name: "Lemon soda", cents: 300, tax: "BEVERAGE", allergens: [] },
      ] },
    ],
  },
};

export async function seedSliceHousePos(c: ClientBase): Promise<void> {
  await c.query(
    `INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref,
       scopes, capabilities, status, last_catalog_sync_at)
     VALUES ($1, $2, 'MOCK', 'mock-merchant-1', 'mock-location-1', 'mock://none', '{}',
       '{READ_CATALOG,WRITE_ORDER,LOOKUP_ORDER,CANCEL_ORDER,STATUS_EVENTS}', 'ACTIVE', now())
     ON CONFLICT (id) DO NOTHING`, [seedId(BASE + 9), seedId(BASE + 1)]);
}
