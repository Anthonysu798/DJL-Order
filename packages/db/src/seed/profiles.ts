// Seed profiles (specs/12 §2). dev and e2e: everything; review: platform users + the stores reviewers use.
import type { ClientBase } from "pg";
import { seedBobaLab } from "./bobaLab.ts";
import { seedPlatform } from "./platform.ts";
import { SEED } from "./seedIds.ts";
import { storeIds, seedStore } from "./storeWriter.ts";
import { PHO_LINH } from "./stores/phoLinh.ts";
import { SLICE_HOUSE, seedSliceHousePos } from "./stores/sliceHouse.ts";
import { MAPLE_TEST_KITCHEN, SMALL_STORES, SOLDOUT_SUSHI } from "./stores/smallStores.ts";

export const PROFILES = ["dev", "e2e", "review"] as const;
export type SeedProfile = (typeof PROFILES)[number];

export async function seedProfile(c: ClientBase, profile: SeedProfile): Promise<void> {
  await seedPlatform(c);
  await seedBobaLab(c);
  if (profile === "review") {
    await seedStore(c, MAPLE_TEST_KITCHEN);
    return;
  }
  await seedStore(c, PHO_LINH);
  await seedOwner(c, PHO_LINH.merchant.id, SEED.phoOwner, "owner@pholinh.test", "Linh");
  await seedStore(c, SLICE_HOUSE);
  await seedSliceHousePos(c);
  await seedOwner(c, SLICE_HOUSE.merchant.id, SEED.sliceOwner, "owner@slicehouse.test", "Marco");
  for (const store of SMALL_STORES) await seedStore(c, store);
  await seedSoldOut(c);
}

/** Someone to sign in as at a store, so its orders can be accepted: Pho Linh has its own drivers (05 §5), Slice House a POS. */
async function seedOwner(c: ClientBase, merchantId: string, userId: string, email: string, name: string): Promise<void> {
  await c.query("INSERT INTO users (id, auth_subject, email, display_name) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [userId, `seed|${email}`, email, name]);
  await c.query("INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'OWNER') ON CONFLICT DO NOTHING", [merchantId, userId]);
}

// `soldout-sushi`: one item until 18:00 store-local today, one indefinitely, one option (02 §4).
async function seedSoldOut(c: ClientBase): Promise<void> {
  const store = storeIds(SOLDOUT_SUSHI.base).store;
  await c.query(
    `INSERT INTO item_availability (store_id, stable_key, kind, unavailable_until, reason) VALUES
       ($1, 'salmon_roll', 'ITEM', (date_trunc('day', now() AT TIME ZONE 'America/Toronto') + interval '18 hours') AT TIME ZONE 'America/Toronto', 'SOLD_OUT'),
       ($1, 'tuna_roll', 'ITEM', NULL, 'SOLD_OUT'),
       ($1, 'spicy_mayo', 'OPTION', NULL, 'SOLD_OUT')
     ON CONFLICT DO NOTHING`, [store]);
}
