// Self-serve merchant onboarding (specs/08 §3, §10 POST /v1/merchant/onboarding/{step}).
// Every step saves on "Continue" and answers with the whole onboarding status (next step, completion %, blockers).
import { z } from "zod";
import { StoreStatusWire, Uuid } from "../auth/index.ts";
import { LOCALE_CODES } from "../locale/index.ts";
import { HoursBody } from "./store.ts";

/** Merchant terms the owner must have seen. TODO(product): bump with every legal revision of the terms. */
export const MERCHANT_AGREEMENT_VERSION = "2026-12-01";

export const ONBOARDING_STEPS = ["account", "business", "store", "hours", "menu", "payments", "fulfillment", "agreement", "submit"] as const;
export const OnboardingStepKey = z.enum(ONBOARDING_STEPS);
export type OnboardingStepKey = z.infer<typeof OnboardingStepKey>;

/** PENDING_M3 = Stripe onboarding (step 6) is not built yet; it does not block submit-for-review. */
export const OnboardingStepStatus = z.enum(["DONE", "TODO", "PENDING_M3"]);

/** Same codes as the domain LIVE checklist (`liveBlockers`, specs/09 §2). */
export const LiveBlockerWire = z.enum([
  "AGREEMENT", "STRIPE_CARD_PAYMENTS", "GST_HST_NUMBER", "PHONE", "ADDRESS_GEOCODE", "MENU", "HOURS", "FULFILLMENT_MODE",
  "PICKUP_INSTRUCTIONS", "REVIEWER_CHECKS", "TEST_ORDER", "QUEBEC_POS", "QUEBEC_FRENCH", "RESTRICTED_ITEMS",
  "FOOD_PERMIT", "AREA_CLOSED",
]);
export type LiveBlockerWire = z.infer<typeof LiveBlockerWire>;

/** Informational notices the UI shows as yellow banners (copy lives in i18n). */
export const OnboardingNotice = z.enum([
  "GST_HST_MISSING", "QST_MISSING", "QUEBEC_POS_REQUIRED", "STRIPE_PENDING_M3", "MAPLE_COURIERS_OFF", "PHONE_VERIFICATION_PENDING",
]);
export type OnboardingNotice = z.infer<typeof OnboardingNotice>;

export const OnboardingStatus = z.strictObject({
  merchant_id: Uuid.nullable(),
  store_id: Uuid.nullable(),
  store_status: StoreStatusWire.nullable(),
  /** Pass as expected_version on the next store-level step. */
  store_version: z.number().int().nullable(),
  steps: z.array(z.strictObject({ step: z.number().int().min(1).max(9), key: OnboardingStepKey, status: OnboardingStepStatus })),
  completion_percent: z.number().int().min(0).max(100),
  next_step: OnboardingStepKey.nullable(),
  /** What still stands between this store and LIVE (admin review checks these again). */
  blockers: z.array(LiveBlockerWire),
  notices: z.array(OnboardingNotice),
  /** Set after a reviewer sent the store back: what to change, and (when rejected) from when it can be submitted again. */
  review: z.strictObject({ note: z.string().max(1000), reapply_after: z.iso.datetime().nullable() }).nullable(),
});
export type OnboardingStatus = z.infer<typeof OnboardingStatus>;

export const OnboardingQuery = z.strictObject({ store_id: Uuid.optional(), merchant_id: Uuid.optional() });

const Phone = z.string().regex(/^\+1[2-9]\d{9}$/);            // Canadian E.164
const PostalCode = z.string().regex(/^[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d$/);
export const ProvinceWire = z.enum(["ON", "QC", "BC", "AB", "MB", "SK", "NS", "NB", "NL", "PE", "YT", "NT", "NU"]);

/** Step 2. Without merchant_id a new merchant is created with the caller as OWNER. Numbers without spaces. */
export const BusinessStep = z.strictObject({
  merchant_id: Uuid.optional(),
  legal_name: z.string().trim().min(2).max(120),
  operating_name: z.string().trim().min(2).max(80),
  business_type: z.enum(["CORPORATION", "SOLE_PROPRIETORSHIP", "PARTNERSHIP"]),
  business_number: z.string().regex(/^\d{9}$/).nullable(),                 // CRA BN, required before LIVE
  gst_hst_number: z.string().regex(/^\d{9}RT\d{4}$/).nullable(),           // 123456789RT0001; null = flagged
  qst_number: z.string().regex(/^\d{10}TQ\d{4}$/).nullable(),              // Quebec only
  contact_email: z.email().max(254),
  contact_phone_e164: Phone,
});
export type BusinessStep = z.infer<typeof BusinessStep>;

/** Companies whose sign-up link we know (`/sign-in?mode=signup&via=deliverect`). */
export const SIGN_UP_PARTNERS = ["deliverect"] as const;
export const SignUpPartner = z.enum(SIGN_UP_PARTNERS);
export type SignUpPartner = z.infer<typeof SignUpPartner>;

/** Step 3. Without store_id a DRAFT store is created; with it, the DRAFT store is updated (expected_version required). */
export const StoreStep = z.strictObject({
  merchant_id: Uuid,
  store_id: Uuid.optional(),
  expected_version: z.number().int().min(0).optional(),
  name: z.string().trim().min(2).max(80),
  slug: z.string().regex(/^[a-z0-9-]{3,60}$/).optional(),
  address_line1: z.string().trim().min(3).max(120),
  city: z.string().trim().min(2).max(60),
  province: ProvinceWire,
  postal_code: PostalCode,
  phone_e164: Phone,
  cuisine_tags: z.array(z.string().regex(/^[a-z_]{2,24}$/)).max(5),
  description: z.string().max(300).nullable(),
  /** The owner first signed up through this partner's link. Counts only when the store is created; staff can correct it. */
  via: SignUpPartner.optional(),
});
export type StoreStep = z.infer<typeof StoreStep>;

/** Step 4: same body and semantics as PUT /v1/merchant/stores/{id}/hours, plus the store. */
export const HoursStep = HoursBody.extend({ store_id: Uuid });
export type HoursStep = z.infer<typeof HoursStep>;

/** OFF · MAPLE_COURIERS (Uber Direct/DoorDash Drive) · OWN_DRIVERS · BOTH. */
export const DeliveryChoice = z.enum(["OFF", "MAPLE_COURIERS", "OWN_DRIVERS", "BOTH"]);

/** How a store delivers. radius_m is required unless OFF; fee and ETA are required for own drivers. */
export const DeliveryTerms = z.strictObject({
  mode: DeliveryChoice,
  radius_m: z.number().int().min(1_000).max(10_000).nullable(),
  own_driver_fee_cents: z.number().int().min(0).max(3_000).nullable(),
  own_driver_eta_minutes: z.number().int().min(10).max(120).nullable(),
});
export type DeliveryTerms = z.infer<typeof DeliveryTerms>;

/** Settings → Delivery after go-live (08 §7, MANAGER+). `couriers_available`: a courier account is connected and its company is switched on for the area. */
export const DeliverySettings = z.strictObject({ version: z.number().int(), delivery: DeliveryTerms, couriers_available: z.boolean() });
export type DeliverySettings = z.infer<typeof DeliverySettings>;
export const DeliverySettingsBody = z.strictObject({ expected_version: z.number().int().min(0), delivery: DeliveryTerms });
export type DeliverySettingsBody = z.infer<typeof DeliverySettingsBody>;

/** Step 7. */
export const FulfillmentStep = z.strictObject({
  store_id: Uuid,
  expected_version: z.number().int().min(0),
  accepts_pickup: z.boolean(),
  pickup_instructions: z.string().max(200).nullable(),
  prep_time_minutes: z.number().int().min(3).max(120).default(15),
  accept_timeout_seconds: z.number().int().min(60).max(600).default(180),
  min_order_cents: z.number().int().min(0).max(500_000).default(0),
  delivery: DeliveryTerms,
});
export type FulfillmentStep = z.infer<typeof FulfillmentStep>;

/** Step 8 (OWNER, recent sign-in). The typed name is the signature; fee payer CUSTOMER is the default. */
export const AgreementStep = z.strictObject({
  store_id: Uuid,
  agreement_version: z.literal(MERCHANT_AGREEMENT_VERSION),
  accepted: z.literal(true),
  signed_name: z.string().trim().min(2).max(120),
  fee_payer: z.enum(["CUSTOMER", "MERCHANT"]),
});
export type AgreementStep = z.infer<typeof AgreementStep>;

/** Step 9: submit for review → READY_FOR_REVIEW. */
export const SubmitStep = z.strictObject({ store_id: Uuid, expected_version: z.number().int().min(0) });
export type SubmitStep = z.infer<typeof SubmitStep>;

/** Store phone check (08 §3 step 3): a 6-digit code goes by SMS to the number saved on the store, never to one in the request. */
export const PhoneCodeRequest = z.strictObject({ store_id: Uuid, locale: z.enum(LOCALE_CODES).optional() });
export type PhoneCodeRequest = z.infer<typeof PhoneCodeRequest>;
export const PhoneCodeSent = z.strictObject({ challenge_id: Uuid, expires_at: z.iso.datetime(), phone_last4: z.string().regex(/^\d{4}$/) });
export type PhoneCodeSent = z.infer<typeof PhoneCodeSent>;
export const PhoneCodeCheck = z.strictObject({ store_id: Uuid, challenge_id: Uuid, code: z.string().regex(/^\d{6}$/) });
export type PhoneCodeCheck = z.infer<typeof PhoneCodeCheck>;
/** The owner finished the practice order on this device (08 §3 step 9). */
export const PracticeOrderDone = z.strictObject({ store_id: Uuid });
export type PracticeOrderDone = z.infer<typeof PracticeOrderDone>;
