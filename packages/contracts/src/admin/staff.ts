// Staff role management (specs/09 §1, §12): an ADMIN grants, changes and takes away staff roles. Each needs a reason, a
// second step ≤ 5 min old and an Idempotency-Key; each answers the staff list (StaffList), with emails masked.
import { z } from "zod";
import { StaffNote } from "../auth/index.ts";
import { PlatformRoleWire } from "./mfa.ts";

const reason = StaffNote;

/** POST /v1/admin/staff. An address without an account gets one; the person signs in by email and sets up a second step. */
export const StaffGrantBody = z.strictObject({ email: z.email().max(254), role: PlatformRoleWire, reason });
export type StaffGrantBody = z.infer<typeof StaffGrantBody>;
/** PUT /v1/admin/staff/{id}/role. */
export const StaffRoleBody = z.strictObject({ role: PlatformRoleWire, reason });
export type StaffRoleBody = z.infer<typeof StaffRoleBody>;
/** POST /v1/admin/staff/{id}/revoke. */
export const StaffRevokeBody = z.strictObject({ reason });
export type StaffRevokeBody = z.infer<typeof StaffRevokeBody>;

/** `details.reason` of a refused staff change. */
export const STAFF_CHANGE_REASONS = ["OWN_ROLE", "LAST_ADMIN", "ALREADY_STAFF", "ACCOUNT_NOT_ACTIVE"] as const;
export type StaffChangeReason = (typeof STAFF_CHANGE_REASONS)[number];
