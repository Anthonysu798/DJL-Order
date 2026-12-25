// The staff roles as the access page offers them (09 §1): the list in the order of the permission table, one line on
// what each may do, and the plain words for a change the API refused.
import type { AdminMe, StaffRow } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import type { OwnWords } from "../admin-actions/index.ts";

export type StaffRole = AdminMe["role"];
/** What a role may do, said in one line. A role added to the contract has to be described here before this compiles. */
export const ROLE_HINT: Readonly<Record<StaffRole, MessageKey>> = { SUPPORT: "access.role.SUPPORT", OPS: "access.role.OPS", FINANCE: "access.role.FINANCE", ADMIN: "access.role.ADMIN" };
export const STAFF_ROLES = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] as const satisfies readonly StaffRole[];

/** A name for a sheet's title and a button's label. The address is the masked one the list already shows. */
export const staffName = (s: StaffRow): string => s.name ?? s.email_masked ?? "";

const REFUSED: OwnWords = { OWN_ROLE: "access.errors.OWN_ROLE", LAST_ADMIN: "access.errors.LAST_ADMIN", ALREADY_STAFF: "access.errors.ALREADY_STAFF", ACCOUNT_NOT_ACTIVE: "access.errors.ACCOUNT_NOT_ACTIVE" };
/** Giving a role: the only field the API can refuse here is the address (the reason is checked before it is sent). */
export const GIVE_WORDS: OwnWords = { ...REFUSED, VALIDATION_FAILED: "access.errors.email" };
/** Changing or removing one: "not found" is someone whose role another admin took away a moment ago. */
export const ROW_WORDS: OwnWords = { ...REFUSED, NOT_FOUND: "access.errors.gone" };
