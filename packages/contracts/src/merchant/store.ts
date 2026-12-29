// Store controls and settings for the merchant dashboard (specs/08 §5, §7; specs/02 §3 hours).
import { z } from "zod";
import { IsoInstant, StoreStatusWire, Uuid } from "../auth/index.ts";

const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const DateOnly = z.iso.date();

export const BusyRequest = z.strictObject({ extra_minutes: z.union([z.literal(0), z.literal(10), z.literal(20), z.literal(30)]) });
/** minutes null + until_resume false = rest of day; until_resume = manual resume only (MANAGER+, 08 §2). */
export const PauseRequest = z.strictObject({
  minutes: z.union([z.literal(15), z.literal(30), z.literal(60)]).nullable(),
  until_resume: z.boolean().default(false),
}).refine((p) => p.minutes === null || !p.until_resume, { path: ["until_resume"], message: "Give a length or until_resume, not both" });

export const WeeklyHoursWire = z.strictObject({
  weekday: z.number().int().min(1).max(7), opens_at: Hhmm, closes_at: Hhmm, service: z.enum(["ALL", "PICKUP", "DELIVERY"]).default("ALL"),
});
export const HoursOverrideWire = z.strictObject({
  date: DateOnly, closed: z.boolean(), opens_at: Hhmm.nullable(), closes_at: Hhmm.nullable(), note: z.string().max(120).nullable(),
});
export const HoursBody = z.strictObject({
  expected_version: z.number().int().min(0),
  weekly: z.array(WeeklyHoursWire).max(70),
  overrides: z.array(HoursOverrideWire).max(60),
});
export type HoursBody = z.infer<typeof HoursBody>;

/** Why a store that looks open gets no orders (EC-242, EC-245). */
export const OrdersOff = z.enum(["FOOD_PERMIT", "AREA_CLOSED"]);
export type OrdersOff = z.infer<typeof OrdersOff>;

export const StoreView = z.strictObject({
  id: Uuid, slug: z.string(), name: z.string(), description: z.string().nullable(), city: z.string(), province: z.string(),
  timezone: z.string(), status: StoreStatusWire, version: z.number().int(),
  pause: z.strictObject({ reason: z.string(), until: IsoInstant.nullable() }).nullable(),
  /** Empty while orders can come in, and for a store that is not live or paused. */
  orders_off: z.array(OrdersOff).max(2),
  busy: z.strictObject({ extra_minutes: z.number().int(), until: IsoInstant.nullable() }),
  open_now: z.boolean(), closes_at: IsoInstant.nullable(), next_open_at: IsoInstant.nullable(),
  accepts_pickup: z.boolean(), accepts_delivery: z.boolean(), order_source: z.enum(["DIRECT", "POS"]),
  prep_time_minutes: z.number().int(), accept_timeout_seconds: z.number().int(),
  /** The store's phone rings once when nobody takes an order (08 §4.4). */
  voice_escalation_enabled: z.boolean(),
  min_order_cents: z.number().int(), max_order_cents: z.number().int(),
  cuisine_tags: z.array(z.string()), pickup_instructions: z.string().nullable(), phone_e164: z.string(),
  hours: z.array(WeeklyHoursWire), overrides: z.array(HoursOverrideWire),
});
export type StoreView = z.infer<typeof StoreView>;

export const StoreSettingsPatch = z.strictObject({
  expected_version: z.number().int().min(0),
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(300).nullable().optional(),
  pickup_instructions: z.string().max(200).nullable().optional(),
  cuisine_tags: z.array(z.string().regex(/^[a-z_]{2,24}$/)).max(5).optional(),
  prep_time_minutes: z.number().int().min(3).max(120).optional(),
  accept_timeout_seconds: z.number().int().min(60).max(600).optional(),
  voice_escalation_enabled: z.boolean().optional(),
  min_order_cents: z.number().int().min(0).max(500_000).optional(),
  accepts_pickup: z.boolean().optional(),
  /** OWNER only: drivers and customers call it, and a new number has not been checked yet. */
  phone_e164: z.string().regex(/^\+1[2-9]\d{2}[2-9]\d{6}$/).optional(),
});
export type StoreSettingsPatch = z.infer<typeof StoreSettingsPatch>;

export const TeamMember = z.strictObject({
  user_id: Uuid, display_name: z.string().nullable(), email_masked: z.string(), role: z.enum(["OWNER", "MANAGER", "STAFF"]),
  store_ids: z.array(Uuid).nullable(), joined_at: IsoInstant, last_active_at: IsoInstant.nullable(),
});
export const InviteRequest = z.strictObject({
  email: z.string().min(3).max(254), role: z.enum(["OWNER", "MANAGER", "STAFF"]), store_ids: z.array(Uuid).max(50).nullable(),
});
