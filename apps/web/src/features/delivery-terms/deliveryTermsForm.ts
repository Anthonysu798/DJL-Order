// How a store delivers, as typed in a form. Setup step 7 and Settings share it; money is typed in dollars, sent in cents.
import type { DeliveryChoice} from "@maple/contracts";
import { type DeliveryTerms } from "@maple/contracts";
import type { Locale } from "@maple/i18n";
import { centsToInput, parsePriceToCents } from "../menu-editor/index.ts";

export type DeliveryMode = (typeof DeliveryChoice.options)[number];
export interface DeliveryTermsForm { mode: DeliveryMode; km: number; fee: string; eta: number }

const MAX_FEE_CENTS = 3_000;
export const NEW_DELIVERY_TERMS: DeliveryTermsForm = { mode: "OFF", km: 3, fee: "4.99", eta: 35 };
export const ownDrivers = (mode: DeliveryMode): boolean => mode === "OWN_DRIVERS" || mode === "BOTH";

/** Null when the fee can't be used; every other field is limited as it is typed. */
export function termsFromForm(f: DeliveryTermsForm): DeliveryTerms | null {
  const own = ownDrivers(f.mode);
  const fee = own ? parsePriceToCents(f.fee) : null;
  if (own && (fee === null || fee > MAX_FEE_CENTS)) return null;
  return { mode: f.mode, radius_m: f.mode === "OFF" ? null : f.km * 1000, own_driver_fee_cents: fee, own_driver_eta_minutes: own ? f.eta : null };
}

/** Fields the store doesn't use now keep a sensible start for when it switches them on. */
export function formFromTerms(d: DeliveryTerms, locale: Locale): DeliveryTermsForm {
  return {
    mode: d.mode, km: d.radius_m === null ? NEW_DELIVERY_TERMS.km : Math.min(10, Math.max(1, Math.round(d.radius_m / 1000))),
    fee: centsToInput(d.own_driver_fee_cents ?? 499, locale), eta: d.own_driver_eta_minutes ?? NEW_DELIVERY_TERMS.eta,
  };
}
