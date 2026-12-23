// Guest contact form rules (03 §5.2 step 2, CHK-007). Client checks are for fast feedback only; the API validates
// again with CheckoutContactBody.
import type { CheckoutContactBody } from "@maple/contracts";
import { toE164 } from "../phone-number/index.ts";

export interface ContactDraft {
  readonly firstName: string;
  readonly lastInitial: string;
  readonly email: string;
  readonly phone: string;
  /** CASL: separate and unchecked by default. */
  readonly marketing: boolean;
}

export const EMPTY_CONTACT: ContactDraft = { firstName: "", lastInitial: "", email: "", phone: "", marketing: false };

export type ContactField = "firstName" | "lastInitial" | "email" | "phone";
export type ContactErrorKey = "firstName" | "lastInitial" | "email" | "phone" | "phoneRequired";
export type ContactResult =
  | { readonly ok: true; readonly body: CheckoutContactBody }
  | { readonly ok: false; readonly errors: Partial<Record<ContactField, ContactErrorKey>> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateContact(d: ContactDraft, phoneRequired: boolean): ContactResult {
  const errors: Partial<Record<ContactField, ContactErrorKey>> = {};
  const firstName = d.firstName.trim();
  const lastInitial = d.lastInitial.trim();
  const email = d.email.trim();
  if (firstName.length < 1 || firstName.length > 40) errors.firstName = "firstName";
  if (!/^\p{L}$/u.test(lastInitial)) errors.lastInitial = "lastInitial";
  if (!EMAIL.test(email) || email.length > 254) errors.email = "email";
  const phone = d.phone.trim() ? toE164(d.phone) : null;
  if (d.phone.trim() && !phone) errors.phone = "phone";
  else if (!phone && phoneRequired) errors.phone = "phoneRequired";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body: { email, phone, first_name: firstName, last_initial: lastInitial.toLocaleUpperCase(), marketing_opt_in: d.marketing } };
}
