// Primary happy-path store (specs/12 §2 `boba-lab-king`): pickup + mock courier delivery, LIVE.
// Merchant "Boba Lab" is fictional; the `owner@chatime.test` login names come from specs/12 §2.
import type { ClientBase } from "pg";
import type { SeedGroup } from "./menuWriter.ts";
import { writeSeedMenu } from "./menuWriter.ts";
import { SEED, seedId } from "./seedIds.ts";
import { seedMerchant, seedPaymentsAccount } from "./storeWriter.ts";

export const TEA_GROUPS: SeedGroup[] = [
  { key: "size", name: "Size", min: 1, max: 1, options: [{ key: "m", name: "Medium", isDefault: true }, { key: "l", name: "Large", delta: 100 }] },
  { key: "sugar", name: "Sugar", min: 1, max: 1, options: ["0", "30", "50", "70", "100"].map((p) => ({ key: `s${p}`, name: `${p}%`, isDefault: p === "70" })) },
  { key: "ice", name: "Ice", min: 1, max: 1, options: ["none", "less", "regular"].map((k) => ({ key: k, name: `${k[0]?.toUpperCase()}${k.slice(1)} ice`, isDefault: k === "regular" })) },
  {
    key: "toppings", name: "Toppings", min: 0, max: 3, maxPerOption: 2,
    options: [{ key: "pearls", name: "Pearls", delta: 75 }, { key: "pudding", name: "Pudding", delta: 90 }, { key: "no_pearls", name: "No pearls", delta: -50 }],
  },
];
const ITEMS: Array<[key: string, name: string, cents: number]> = [
  ["classic_milk_tea", "Classic Milk Tea", 625], ["taro_milk_tea", "Taro Milk Tea", 675], ["brown_sugar_latte", "Brown Sugar Latte", 725],
];

export async function seedBobaLab(c: ClientBase): Promise<void> {
  await seedMerchant(c, { id: SEED.chatime, legalName: "Boba Lab Test Ltd", name: "Boba Lab", gst: "123456789RT0001", email: "owner@chatime.test", phone: "+14165550100" },
    [[SEED.owner, "OWNER"], [SEED.manager, "MANAGER"], [SEED.staff, "STAFF"]]);
  await c.query(
    `INSERT INTO stores (id, merchant_id, slug, name, phone_e164, address_line1, city, province, postal_code, location,
       status, accepts_pickup, accepts_delivery, cuisine_tags, price_level)
     VALUES ($1, $2, 'boba-lab-king', 'Boba Lab King St', '+14165550101', '100 King St W', 'Toronto', 'ON', 'M5X 1A9',
       'SRID=4326;POINT(-79.38 43.65)', 'DRAFT', true, true, '{bubble_tea}', 1)
     ON CONFLICT (id) DO NOTHING`, [SEED.bobaLab, SEED.chatime]);
  for (let weekday = 1; weekday <= 7; weekday++) {
    await c.query("INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) VALUES ($1, $2, '10:00', '22:00') ON CONFLICT DO NOTHING", [SEED.bobaLab, weekday]);
  }
  await c.query(
    `INSERT INTO delivery_zones (id, store_id, kind, mode, radius_m) VALUES ($1, $2, 'RADIUS', 'PLATFORM_COURIER_API', 5000) ON CONFLICT DO NOTHING`,
    [seedId(110), SEED.bobaLab]);
  await writeSeedMenu(c, SEED.bobaLab, SEED.bobaMenu, 200, {
    groups: TEA_GROUPS,
    categories: [{
      key: "milk_tea", name: "Milk tea",
      items: ITEMS.map(([key, name, cents], i) => ({ key, name, cents, tax: "BEVERAGE", groups: TEA_GROUPS.map((g) => g.key), allergens: ["MILK"], popular: i + 1 })),
    }],
  });
  await c.query(
    `UPDATE stores SET active_menu_version_id = $2, status = 'LIVE', live_at = now(), version = version + 1
     WHERE id = $1 AND active_menu_version_id IS NULL`, [SEED.bobaLab, SEED.bobaMenu]);
  await seedPaymentsAccount(c, SEED.chatime, 1);
}
