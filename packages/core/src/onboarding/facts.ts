// Everything the onboarding status and the LIVE checklist need, read in the caller's transaction (RLS applies).
import { MERCHANT_AGREEMENT_VERSION } from "@maple/contracts";
import type { PoolClient } from "pg";
import { anyCourierEnabled, capabilityEnabled } from "../access/index.ts";

export interface MerchantFacts {
  readonly id: string;
  readonly gstHstNumber: string | null;
  readonly qstNumber: string | null;
  readonly agreementCurrent: boolean;
  readonly agreementByOwner: boolean;
  readonly cardPaymentsActive: boolean;
}

export interface StoreFacts {
  readonly id: string;
  readonly status: "DRAFT" | "READY_FOR_REVIEW" | "LIVE" | "PAUSED" | "SUSPENDED" | "RETIRED";
  readonly version: number;
  readonly province: string;
  readonly orderSource: "DIRECT" | "POS";
  readonly acceptsPickup: boolean;
  readonly acceptsDelivery: boolean;
  readonly pickupInstructionsPresent: boolean;
  readonly geocodeRooftop: boolean;
  readonly savedSteps: readonly number[];
  readonly frenchNamesPresent: boolean;
  readonly hoursSet: boolean;
  readonly menuPublished: boolean;
  readonly hasAvailableItem: boolean;
  readonly hasRestrictedItems: boolean;
  readonly feePolicySet: boolean;
  readonly posSrmCertified: boolean;
  /** Chosen, but no courier account is connected, or its company is not switched on for this area. */
  readonly mapleCouriersOff: boolean;
  readonly unregisteredAllowed: boolean;
  readonly phoneVerified: boolean;
  readonly practiceOrderDone: boolean;
  /** Reviewer ticks recorded on the store (09 §2 #4, #6, #8, #9), e.g. ["ADDRESS", "PRICES"]. */
  readonly reviewChecks: readonly string[];
  /** A checked food licence, still good today. The reviewers' test store needs neither this nor an open place. */
  readonly foodPermitValid: boolean;
  readonly placeOpen: boolean;
  readonly reviewNote: string | null;
  readonly reapplyAfter: Date | null;
}

export async function readMerchantFacts(tx: PoolClient, merchantId: string): Promise<MerchantFacts | null> {
  const { rows } = await tx.query<{
    id: string; gst_hst_number: string | null; qst_number: string | null; agreement_version: string | null;
    agreement_accepted_at: Date | null; by_owner: boolean; card_active: boolean;
  }>(
    `SELECT m.id, m.gst_hst_number, m.qst_number, m.agreement_version, m.agreement_accepted_at,
       EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = m.id AND mm.user_id = m.agreement_accepted_by
               AND mm.role = 'OWNER' AND mm.revoked_at IS NULL) AS by_owner,
       EXISTS (SELECT 1 FROM stripe_accounts sa WHERE sa.merchant_id = m.id AND sa.card_payments_status = 'active') AS card_active
     FROM merchants m WHERE m.id = $1`, [merchantId]);
  const m = rows[0];
  if (!m) return null;
  return {
    id: m.id, gstHstNumber: m.gst_hst_number, qstNumber: m.qst_number,
    agreementCurrent: m.agreement_accepted_at !== null && m.agreement_version === MERCHANT_AGREEMENT_VERSION,
    agreementByOwner: m.by_owner, cardPaymentsActive: m.card_active,
  };
}

interface StoreRow {
  id: string; status: StoreFacts["status"]; version: number; province: string; city: string; order_source: "DIRECT" | "POS";
  accepts_pickup: boolean; accepts_delivery: boolean; pickup_instructions: string | null; geocode_quality: string | null;
  onboarding_steps: number[]; has_french: boolean; hours_set: boolean; menu_published: boolean; has_available_item: boolean;
  has_restricted: boolean; fee_policy_set: boolean; pos_srm: boolean; maple_couriers: boolean;
  phone_verified: boolean; practice_done: boolean; review_checks: string[];
  review_note: string | null; reapply_after: Date | null; permit_ok: boolean; place_ok: boolean;
}

const STORE_SQL = `
  SELECT (s.review_only OR store_permit_valid(s.id, 'FOOD_PREMISES', $2)) AS permit_ok, (s.review_only OR place_open(s.province, s.city_key)) AS place_ok,
    s.review_note, s.reapply_after, s.id, s.status, s.version, s.province, s.city, s.order_source, s.accepts_pickup, s.accepts_delivery, s.pickup_instructions,
    s.geocode_quality, s.onboarding_steps, (s.phone_verified_at IS NOT NULL) AS phone_verified, (s.practice_order_at IS NOT NULL) AS practice_done,
    -- A price check counts only for the menu it was made on: republishing afterwards needs a new check.
    ARRAY(SELECT k.key FROM jsonb_each(s.review_checks) k WHERE k.key <> 'PRICES' OR k.value->>'menu' = s.active_menu_version_id::text) AS review_checks, (s.name_i18n ? 'fr-CA') AS has_french,
    EXISTS (SELECT 1 FROM store_hours h WHERE h.store_id = s.id) AS hours_set,
    (s.active_menu_version_id IS NOT NULL) AS menu_published,
    EXISTS (SELECT 1 FROM menu_items i WHERE i.menu_version_id = s.active_menu_version_id AND NOT EXISTS (
      SELECT 1 FROM item_availability a WHERE a.store_id = s.id AND a.kind = 'ITEM' AND a.stable_key = i.stable_key
        AND (a.unavailable_until IS NULL OR a.unavailable_until > $2))) AS has_available_item,
    EXISTS (SELECT 1 FROM menu_items i WHERE i.menu_version_id = s.active_menu_version_id
            AND i.tax_category IN ('ALCOHOL', 'CANNABIS', 'TOBACCO')) AS has_restricted,
    EXISTS (SELECT 1 FROM fee_policies f WHERE f.store_id = s.id AND f.effective_from <= $2
            AND (f.effective_to IS NULL OR f.effective_to > $2)) AS fee_policy_set,
    EXISTS (SELECT 1 FROM pos_connections p JOIN srm_certified_pos c ON c.provider = p.provider
            WHERE p.store_id = s.id AND p.status = 'ACTIVE') AS pos_srm,
    EXISTS (SELECT 1 FROM delivery_zones z WHERE z.store_id = s.id AND z.active AND z.mode = 'PLATFORM_COURIER_API') AS maple_couriers
  FROM stores s WHERE s.id = $1`;

export async function readStoreFacts(tx: PoolClient, storeId: string, now: Date): Promise<StoreFacts | null> {
  const { rows } = await tx.query<StoreRow>(STORE_SQL, [storeId, now]);
  const s = rows[0];
  if (!s) return null;
  const unregisteredAllowed = await capabilityEnabled(tx, "merchant.unregistered_allowed", { storeId: s.id, province: s.province, city: s.city });
  return {
    id: s.id, status: s.status, version: s.version, province: s.province, orderSource: s.order_source,
    acceptsPickup: s.accepts_pickup, acceptsDelivery: s.accepts_delivery,
    pickupInstructionsPresent: (s.pickup_instructions ?? "").trim().length > 0,
    geocodeRooftop: s.geocode_quality === "ROOFTOP", savedSteps: s.onboarding_steps, frenchNamesPresent: s.has_french,
    hoursSet: s.hours_set, menuPublished: s.menu_published, hasAvailableItem: s.has_available_item,
    hasRestrictedItems: s.has_restricted, feePolicySet: s.fee_policy_set, posSrmCertified: s.pos_srm,
    mapleCouriersOff: s.maple_couriers && !await anyCourierEnabled(tx, { storeId: s.id, province: s.province, city: s.city }), unregisteredAllowed,
    phoneVerified: s.phone_verified, practiceOrderDone: s.practice_done, reviewChecks: s.review_checks,
    foodPermitValid: s.permit_ok, placeOpen: s.place_ok, reviewNote: s.review_note, reapplyAfter: s.reapply_after,
  };
}
