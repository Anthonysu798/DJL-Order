// Street address form rules (03 §5.2 step 3, 05 §3.2), shared by checkout and the address book. Client checks are for fast feedback only; the API cleans,
// validates and geocodes again (CheckoutAddressBody). The address never leaves this page except to our API.
import type { AccountAddress, CheckoutAddressBody } from "@maple/contracts";

export const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;
export type AddressProvince = (typeof PROVINCES)[number];

export interface AddressDraft {
  readonly line1: string;
  readonly line2: string;
  readonly city: string;
  readonly province: AddressProvince;
  readonly postal: string;
  readonly notes: string;
  readonly leaveAtDoor: boolean;
}

export const emptyAddress = (province: AddressProvince = "ON"): AddressDraft =>
  ({ line1: "", line2: "", city: "", province, postal: "", notes: "", leaveAtDoor: false });

/** A saved address as a starting point. An unreadable street starts empty, so the person types it again. */
export function draftFrom(a: AccountAddress): AddressDraft {
  const province = PROVINCES.find((p) => p === a.province) ?? "ON";
  return { ...emptyAddress(province), line1: a.line1 ?? "", line2: a.line2 ?? "", city: a.city, postal: a.postal_code, notes: a.notes ?? "" };
}

export type AddressField = "line1" | "city" | "postal";
export type AddressErrorKey = "line1" | "city" | "postal" | "postalProvince";
export type AddressErrors = Partial<Record<AddressField, AddressErrorKey>>;
export type AddressResult =
  | { readonly ok: true; readonly body: CheckoutAddressBody }
  | { readonly ok: false; readonly errors: AddressErrors };

/** The order the fields are read in; the first one that is wrong gets the focus. */
export const ADDRESS_FIELDS: readonly AddressField[] = ["line1", "city", "postal"];
// The postal code is also checked against the province, so changing either one clears its message.
const FIELD_OF: Partial<Record<keyof AddressDraft, AddressField>> = { line1: "line1", city: "city", postal: "postal", province: "postal" };

/** The messages left after an edit: a field that was just changed is no longer marked until the next check. */
export function errorsAfter(errors: AddressErrors, patch: Partial<AddressDraft>): AddressErrors {
  const edited = new Set(Object.keys(patch).map((k) => FIELD_OF[k as keyof AddressDraft]));
  if (!ADDRESS_FIELDS.some((f) => errors[f] && edited.has(f))) return errors;
  const left: AddressErrors = {};
  for (const f of ADDRESS_FIELDS) {
    const key = errors[f];
    if (key && !edited.has(f)) left[f] = key;
  }
  return left;
}

const POSTAL = /^([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])\s?-?(\d[ABCEGHJ-NPRSTV-Z]\d)$/;
/** First letter of the postal code → provinces it can belong to (Canada Post). */
const FIRST_LETTER: Readonly<Record<string, readonly AddressProvince[]>> = {
  A: ["NL"], B: ["NS"], C: ["PE"], E: ["NB"], G: ["QC"], H: ["QC"], J: ["QC"], K: ["ON"], L: ["ON"], M: ["ON"], N: ["ON"], P: ["ON"],
  R: ["MB"], S: ["SK"], T: ["AB"], V: ["BC"], X: ["NT", "NU"], Y: ["YT"],
};

/** "m5v2t6" → "M5V 2T6", or null. */
export function normalizePostal(input: string): string | null {
  const m = POSTAL.exec(input.trim().toUpperCase());
  return m ? `${m[1]} ${m[2]}` : null;
}

export function validateAddress(d: AddressDraft): AddressResult {
  const errors: Partial<Record<AddressField, AddressErrorKey>> = {};
  const line1 = d.line1.trim();
  if (line1.length < 3 || !/\d/.test(line1)) errors.line1 = "line1";
  if (!d.city.trim()) errors.city = "city";
  const postal = normalizePostal(d.postal);
  if (!postal) errors.postal = "postal";
  else if (!FIRST_LETTER[postal[0] ?? ""]?.includes(d.province)) errors.postal = "postalProvince";
  if (Object.keys(errors).length > 0 || !postal) return { ok: false, errors };
  return {
    ok: true,
    body: {
      line1: line1.slice(0, 120), line2: d.line2.trim().slice(0, 40) || null, city: d.city.trim().slice(0, 60), province: d.province,
      postal_code: postal, notes: d.notes.trim().slice(0, 400) || null, leave_at_door: d.leaveAtDoor, save: false,
    },
  };
}
