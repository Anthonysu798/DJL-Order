// Store profile and ordering settings (08 §7, MANAGER+). Merchant text is screened at write time (02 §8).
import { AppError, type StoreSettingsPatch, type StoreView } from "@maple/contracts";
import { screenMerchantText, type MerchantTextField } from "@maple/domain";
import { withActor } from "@maple/db";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { StoreDeps } from "./getStore.ts";
import { readStoreView } from "./storeView.ts";

const TEXT_FIELDS: ReadonlyArray<[keyof StoreSettingsPatch, string, MerchantTextField]> = [
  ["name", "name", "STORE_NAME"], ["description", "description", "STORE_DESCRIPTION"],
  ["pickup_instructions", "pickup_instructions", "PICKUP_INSTRUCTIONS"],
];
const PLAIN_FIELDS: ReadonlyArray<keyof StoreSettingsPatch> = [
  "cuisine_tags", "prep_time_minutes", "accept_timeout_seconds", "voice_escalation_enabled", "min_order_cents", "accepts_pickup", "phone_e164",
];

function screened(field: MerchantTextField, value: string, path: string): string {
  const r = screenMerchantText(field, value);
  if (r.status !== "OK") throw new AppError("UNSAFE_TEXT", "This text can't be used. Remove links, contact details or instructions.", { fields: [{ path, code: r.status }] });
  return r.text;
}

export async function updateStoreSettings(deps: StoreDeps, actor: MerchantActor, storeId: string, patch: StoreSettingsPatch): Promise<StoreView> {
  requireRole(actor, storeId, patch.phone_e164 === undefined ? "MANAGER" : "OWNER");
  const now = deps.clock.now();
  const sets: string[] = [];
  const values: unknown[] = [storeId, patch.expected_version];
  for (const [key, column, field] of TEXT_FIELDS) {
    const v = patch[key];
    if (v === undefined) continue;
    values.push(v === null ? null : screened(field, String(v), key));
    sets.push(`${column} = $${values.length}`);
  }
  for (const key of PLAIN_FIELDS) {
    if (patch[key] === undefined) continue;
    values.push(patch[key]);
    sets.push(`${key} = $${values.length}`);
  }
  return withActor(deps.pool, merchantDbContext(actor), async (tx) => {
    const before = await readStoreView(tx, storeId, now);
    if (patch.accepts_pickup === false && !before.accepts_delivery) {
      throw new AppError("VALIDATION_FAILED", "Keep pickup or delivery on", { fields: [{ path: "accepts_pickup", code: "no_way_to_order" }] });
    }
    if (sets.length > 0) {
      const done = await tx.query(`UPDATE stores SET ${sets.join(", ")}, version = version + 1 WHERE id = $1 AND version = $2`, values);
      if (done.rowCount === 0) throw new AppError("REVISION_CONFLICT", "Someone else changed this store. Reload and try again.");
    }
    return readStoreView(tx, storeId, now);
  });
}
