// Step 3 "Your store" (08 §3). Creates the DRAFT store (OWNER of the merchant, MRC-002) or edits it while DRAFT.
// Location comes from the geocoder port (postal code; never Google from core). Quebec stores must take orders through
// a certified POS (02 §10.8, POS-010), so their order_source is POS and the owner sees QUEBEC_POS_REQUIRED.
import { AppError, type OnboardingStatus, type StoreStep } from "@maple/contracts";
import { screenMerchantText, type MerchantTextField } from "@maple/domain";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { requireRole, type MerchantActor } from "../access/index.ts";
import { lockDraftStore, ownerDbContext, requireMerchantOwner } from "./ownerScope.ts";
import type { OnboardingDeps, StepOptions, StepResult } from "./ports.ts";
import { runStep } from "./readStatus.ts";
import { isSlugTaken, proposeSlug, resolveStorePlace, slugVariant, type StorePlace } from "./storePlace.ts";

function screened(field: MerchantTextField, value: string, path: string): string {
  const r = screenMerchantText(field, value);
  if (r.status !== "OK") throw new AppError("UNSAFE_TEXT", "This text can't be used. Remove links, contact details or instructions.", { fields: [{ path, code: r.status }] });
  return r.text;
}

/** One spelling per city, so its switch finds the restaurant (09 §3.4): "Toronto , ON" and "St. John’s" are Toronto and St. John's. */
export const tidyCity = (city: string, province: string): string =>
  city.normalize("NFC").replace(/[’‘`]/g, "'").replace(/\s+/g, " ")
    .replace(/[ ,]+([a-z]{2})$/i, (all, code: string) => (code.toUpperCase() === province ? "" : all)).replace(/[ ,.]+$/, "").trim() || city.trim();

interface StoreValues { name: string; city: string; description: string | null; place: StorePlace }

async function insertStore(tx: PoolClient, input: StoreStep, v: StoreValues, now: Date): Promise<string> {
  const id = uuidv7(now.getTime());
  const base = input.slug ?? proposeSlug(v.name, v.city);
  for (let attempt = 0; attempt < 4; attempt++) {
    const slug = attempt === 0 ? base : slugVariant(base);
    await tx.query("SAVEPOINT store_slug");
    try {
      await tx.query(
        `INSERT INTO stores (id, merchant_id, slug, name, description, cuisine_tags, phone_e164, address_line1, city, province, postal_code,
           location, geocode_quality, timezone, order_source, onboarding_steps, created_at, located_at, joined_via)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ST_SetSRID(ST_MakePoint($12, $13), 4326)::geography, $14, $15, $16, '{3}', $17, $17, $18)`,
        [id, input.merchant_id, slug, v.name, v.description, input.cuisine_tags, input.phone_e164, input.address_line1, v.city, input.province,
          v.place.postalCode, v.place.lng, v.place.lat, v.place.geocodeQuality, v.place.timezone, input.province === "QC" ? "POS" : "DIRECT", now, input.via ? "PARTNER" : "DIRECT"]);
      await tx.query("RELEASE SAVEPOINT store_slug");
      return id;
    } catch (error) {
      await tx.query("ROLLBACK TO SAVEPOINT store_slug");
      if (!isSlugTaken(error)) throw error;
      if (input.slug) throw new AppError("VALIDATION_FAILED", "This web address is taken. Try another.", { fields: [{ path: "slug", code: "taken" }] });
    }
  }
  throw new AppError("VALIDATION_FAILED", "Pick a web address for your store", { fields: [{ path: "slug", code: "taken" }] });
}

async function updateStore(tx: PoolClient, input: StoreStep, storeId: string, v: StoreValues, userId: string, now: Date): Promise<void> {
  const draft = await lockDraftStore(tx, storeId, userId, input.expected_version);
  if (draft.merchantId !== input.merchant_id) throw new AppError("NOT_FOUND", "Store not found");
  await tx.query("SAVEPOINT store_slug");
  try {
    await tx.query(
      `UPDATE stores SET slug = coalesce($2, slug), name = $3, description = $4, cuisine_tags = $5, phone_e164 = $6, address_line1 = $7,
         city = $8, province = $9, postal_code = $10, location = ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography, geocode_quality = $13,
         timezone = $14, order_source = CASE WHEN $9 = 'QC' THEN 'POS' ELSE order_source END, located_at = $15, version = version + 1
       WHERE id = $1`,
      [storeId, input.slug ?? null, v.name, v.description, input.cuisine_tags, input.phone_e164, input.address_line1, v.city,
        input.province, v.place.postalCode, v.place.lng, v.place.lat, v.place.geocodeQuality, v.place.timezone, now]);
  } catch (error) {
    await tx.query("ROLLBACK TO SAVEPOINT store_slug");
    if (isSlugTaken(error)) throw new AppError("VALIDATION_FAILED", "This web address is taken. Try another.", { fields: [{ path: "slug", code: "taken" }] });
    throw error;
  }
}

export async function saveStore(
  deps: OnboardingDeps, actor: MerchantActor, input: StoreStep, options: StepOptions = {},
): Promise<StepResult<OnboardingStatus>> {
  const storeId = input.store_id;
  if (storeId) {
    requireRole(actor, storeId, "OWNER");
    if (input.expected_version === undefined) {
      throw new AppError("VALIDATION_FAILED", "expected_version is required to change a store", { fields: [{ path: "expected_version", code: "required" }] });
    }
  } else if (!actor.merchantIds.includes(input.merchant_id)) {
    throw new AppError("NOT_FOUND", "Business not found");
  }
  const city = tidyCity(input.city, input.province);
  const values: StoreValues = {
    city,
    name: screened("STORE_NAME", input.name, "name"),
    description: input.description === null ? null : screened("STORE_DESCRIPTION", input.description, "description"),
    place: await resolveStorePlace(deps, { line1: input.address_line1, city, province: input.province, postalCode: input.postal_code }),
  };
  const ctx = { ...ownerDbContext(actor), userId: actor.userId, actorKey: `user:${actor.userId}` };
  return runStep(deps, ctx, { operation: "store", request: input, options }, async (tx, now) => {
    if (storeId) {
      await updateStore(tx, input, storeId, values, actor.userId, now);
      return { storeId };
    }
    await requireMerchantOwner(tx, input.merchant_id, actor.userId, { allStores: true });
    return { storeId: await insertStore(tx, input, values, now) };
  });
}
