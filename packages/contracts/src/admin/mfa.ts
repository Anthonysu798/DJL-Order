// Admin sign-in second factor (ADM-001). The secret is shown once, while the authenticator app is being set up.
import { z } from "zod";
import { StaffNote } from "../auth/index.ts";

export const PlatformRoleWire = z.enum(["SUPPORT", "OPS", "FINANCE", "ADMIN"]);
export const AdminMe = z.strictObject({
  role: PlatformRoleWire, enrolled: z.boolean(),
  /** Which second steps this person has set up. `enrolled` = at least one. */
  totp: z.boolean(), passkeys: z.number().int().min(0),
  /** This session may use /v1/admin/*. False → set up the authenticator, or enter a code. */
  ready: z.boolean(),
  /** Seconds left of the 5-minute "confirmed it's you" window; 0 → a sensitive change asks for a new code. */
  recent_auth_s: z.number().int().min(0),
});
export type AdminMe = z.infer<typeof AdminMe>;
export const TotpSetup = z.strictObject({ secret: z.string().regex(/^[A-Z2-7]{32}$/), otpauth_uri: z.string().max(300) });
export type TotpSetup = z.infer<typeof TotpSetup>;
export const TotpCode = z.strictObject({ code: z.string().regex(/^\d{6}$/) });

/** People with a staff role and how they sign in (ADMIN only). No names of customers here; emails are masked. */
export const StaffRow = z.strictObject({
  user_id: z.uuid(), name: z.string().nullable(), email_masked: z.string().nullable(), role: PlatformRoleWire, is_me: z.boolean(),
  totp: z.boolean(), passkeys: z.number().int().min(0), locked_until: z.iso.datetime({ offset: true }).nullable(), last_seen_at: z.iso.datetime({ offset: true }).nullable(),
});
export type StaffRow = z.infer<typeof StaffRow>;
export const StaffList = z.strictObject({ staff: z.array(StaffRow) });
export type StaffList = z.infer<typeof StaffList>;
export const StaffResetBody = z.strictObject({ reason: StaffNote });
