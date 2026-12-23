// Passwordless sign-in (specs/10 SEC-014) and the signed-in merchant view (specs/08 §10 GET /v1/merchant/me).
import { z } from "zod";
import { LocaleCode } from "../locale/index.ts";

export const Uuid = z.uuid();
export const IsoInstant = z.iso.datetime({ offset: true });

export const OtpStartRequest = z.strictObject({
  email: z.string().min(3).max(254),
  /** SIGN_UP (08 §3 step 1) also sends a code to new addresses; the account is created at verify. */
  purpose: z.enum(["SIGN_IN", "STEP_UP", "SIGN_UP"]).default("SIGN_IN"),
  /** Language of the page asking: the code email is written in it (07 §8). */
  locale: LocaleCode.default("en-CA"),
});
/** PUT /v1/auth/locale — the signed-in person's language (07 §8: persisted in cookie + account). */
export const SetLocaleRequest = z.strictObject({ locale: LocaleCode });
/** Same answer whether or not an account exists (no enumeration). */
export const OtpStartResponse = z.strictObject({ challenge_id: Uuid, expires_at: IsoInstant });

/** Profile for a SIGN_UP challenge; ignored when the address already has an account (it simply signs in). */
export const SignUpProfile = z.strictObject({
  email: z.string().min(3).max(254),
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().min(1).max(60),
  locale: LocaleCode.default("en-CA"),
});
export type SignUpProfile = z.infer<typeof SignUpProfile>;

export const OtpVerifyRequest = z.strictObject({ challenge_id: Uuid, code: z.string().regex(/^\d{6}$/), sign_up: SignUpProfile.optional(),
  /** Where the person signs in: the restaurant dashboard, or their own customer account. */
  surface: z.enum(["MERCHANT", "CUSTOMER"]).default("MERCHANT"),
});

export const MemberRole = z.enum(["OWNER", "MANAGER", "STAFF"]);
export type MemberRole = z.infer<typeof MemberRole>;
export const StoreStatusWire = z.enum(["DRAFT", "READY_FOR_REVIEW", "LIVE", "PAUSED", "SUSPENDED", "RETIRED"]);

export const MeStore = z.strictObject({
  id: Uuid, slug: z.string(), name: z.string(), city: z.string(), status: StoreStatusWire, role: MemberRole,
});
export const MeResponse = z.strictObject({
  user: z.strictObject({ id: Uuid, display_name: z.string().nullable(), locale: LocaleCode }),
  merchants: z.array(z.strictObject({ id: Uuid, name: z.string(), role: MemberRole })),
  stores: z.array(MeStore),
  recent_auth_at: IsoInstant,
});
export type MeResponse = z.infer<typeof MeResponse>;
