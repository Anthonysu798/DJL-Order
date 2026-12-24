// Store review and status actions (specs/09 §2, §12). Business facts only: owner names, emails and phones stay out.
import { z } from "zod";
import { IsoInstant, StoreStatusWire, Uuid } from "../auth/index.ts";
import { LiveBlockerWire } from "../merchant/index.ts";
import { StorePermits } from "../permits/index.ts";
import { SafetyIncident } from "../safety/index.ts";

/** Manual reviewer ticks: #4 address on the map (only without a rooftop geocode), #6 prices, #8 zones, #9 photos. */
export const ReviewCheckKey = z.enum(["ADDRESS", "PRICES", "PHOTOS", "ZONES"]);
export type ReviewCheckKey = z.infer<typeof ReviewCheckKey>;

export const AdminStoreRow = z.strictObject({
  id: Uuid, name: z.string().max(120), merchant_name: z.string().max(200), city: z.string().max(80), province: z.string().max(2),
  status: StoreStatusWire, submitted_at: IsoInstant.nullable(), blockers: z.array(LiveBlockerWire),
  /** One reviewer has approved; a second person must co-sign (pilot rule). */
  awaiting_cosign: z.boolean(), version: z.number().int(),
});
export type AdminStoreRow = z.infer<typeof AdminStoreRow>;
export const AdminStoreQuery = z.strictObject({ status: z.enum(["READY_FOR_REVIEW", "LIVE", "PAUSED", "SUSPENDED"]).default("READY_FOR_REVIEW") });
export const AdminStoreList = z.strictObject({ stores: z.array(AdminStoreRow).max(200) });
export type AdminStoreList = z.infer<typeof AdminStoreList>;

export const JoinedVia = z.enum(["DIRECT", "PARTNER"]);
export type JoinedVia = z.infer<typeof JoinedVia>;

export const AdminStoreDetail = AdminStoreRow.extend({
  /** How it came to us. DIRECT ranks first when equally good (06 §5.1); no money can change it. */
  joined_via: JoinedVia,
  slug: z.string(), address_line1: z.string().max(200), postal_code: z.string().max(10), order_source: z.enum(["DIRECT", "POS"]),
  accepts_pickup: z.boolean(), accepts_delivery: z.boolean(), pickup_instructions: z.string().max(400).nullable(),
  item_count: z.number().int(), items_without_allergens: z.number().int(),
  /** Up to five items to compare with the restaurant's own menu (09 §2 #6); the same five until the menu changes. */
  sample_items: z.array(z.strictObject({ name: z.string().max(200), price_cents: z.number().int() })).max(5),
  checks: z.record(ReviewCheckKey, z.boolean()), needs_address_check: z.boolean(),
  approval: z.strictObject({ by_me: z.boolean(), requested_at: IsoInstant }).nullable(),
  /** EC-165, EC-244: food-safety stops that are still open. The store sells again when the last one is closed. */
  stops: z.array(SafetyIncident).max(20),
  permits: StorePermits,
  pause_reason: z.string().max(40).nullable(), review_note: z.string().max(1000).nullable(),
});
export type AdminStoreDetail = z.infer<typeof AdminStoreDetail>;

const version = z.number().int().min(0);
const reason = z.string().trim().min(10).max(500);
/** Sent to the owner by email, so it is plain text without links. */
const note = z.string().trim().min(10).max(1000).refine((v) => !/https?:|www\./i.test(v), "no links");
export const AdminStoreAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("check"), expected_version: version, key: ReviewCheckKey, done: z.boolean() }),
  z.strictObject({ action: z.literal("approve"), expected_version: version, reason }),
  z.strictObject({ action: z.literal("request_changes"), expected_version: version, note }),
  z.strictObject({ action: z.literal("reject"), expected_version: version, note }),
  z.strictObject({ action: z.literal("pause"), expected_version: version, reason }),
  z.strictObject({ action: z.literal("resume"), expected_version: version, reason }),
  z.strictObject({ action: z.literal("suspend"), expected_version: version, reason, cause: z.enum(["FOOD_SAFETY", "OTHER"]).default("OTHER") }),
  z.strictObject({ action: z.literal("reinstate"), expected_version: version, reason }),
  z.strictObject({ action: z.literal("set_joined"), expected_version: version, via: JoinedVia, reason }),
]);
export type AdminStoreAction = z.infer<typeof AdminStoreAction>;
