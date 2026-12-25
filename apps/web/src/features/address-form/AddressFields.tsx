// The street-address inputs in the customer site's look (the approved Web-Settings-Addresses board): labels inside the
// fields, browser autofill, each error under its own field and tied to it (UX-006-5). The names line1, city and postal
// are what useAddressForm looks for when it moves the focus to the first field that is wrong.
"use client";
import { formatCount, useLocale, useT } from "@maple/i18n";
import { ArrowDown01Icon, Icon } from "@maple/ui";
import { useId } from "react";
import { KitField } from "../shop-kit/index.ts";
import { PROVINCES, type AddressField, type AddressProvince } from "./addressForm.ts";
import type { AddressFormState } from "./useAddressForm.ts";
import "./styles/addresses.css";

/** What the API accepts for the notes (AddAddressBody, CheckoutAddressBody). */
const NOTES_MAX = 400;

export function AddressFields({ form, disabled = false }: { readonly form: AddressFormState; readonly disabled?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const provinceId = useId();
  const { draft, errors, set } = form;
  const err = (f: AddressField) => (errors[f] ? t(`checkout.address.errors.${errors[f]}`) : undefined);
  return (
    <>
      <div className="adr-grid">
        <KitField className="c4" name="line1" label={t("places.form.street")} placeholder={t("places.form.streetExample")} autoComplete="address-line1" required
          maxLength={120} disabled={disabled} value={draft.line1} onChange={(e) => set({ line1: e.target.value })} error={err("line1")} />
        <KitField className="c2" name="line2" label={t("places.form.unit")} placeholder={t("places.form.unitExample")} autoComplete="address-line2"
          maxLength={40} disabled={disabled} value={draft.line2} onChange={(e) => set({ line2: e.target.value })} />
        <KitField className="c2" name="city" label={t("places.form.city")} placeholder={t("places.form.cityExample")} autoComplete="address-level2" required
          maxLength={60} disabled={disabled} value={draft.city} onChange={(e) => set({ city: e.target.value })} error={err("city")} />
        <div className="fw c2">
          <label className="fl wb-sel" htmlFor={provinceId}>
            <select id={provinceId} name="province" autoComplete="address-level1" disabled={disabled} value={draft.province}
              onChange={(e) => set({ province: e.target.value as AddressProvince })}>
              {PROVINCES.map((p) => <option key={p} value={p}>{t(`places.province.${p}`)}</option>)}
            </select>
            <span className="fl-l">{t("places.form.province")}</span>
            <Icon icon={ArrowDown01Icon} className="i s" />
          </label>
        </div>
        <KitField className="c2 adr-postal" name="postal" label={t("places.form.postal")} placeholder={t("places.form.postalExample")} autoComplete="postal-code"
          autoCapitalize="characters" spellCheck={false} required maxLength={7} disabled={disabled} value={draft.postal}
          onChange={(e) => set({ postal: e.target.value })} error={err("postal")} />
      </div>
      <label className="adr-ta">
        <span>{t("places.form.notes")} <span className="adr-opt">{t("places.form.optional")}</span></span>
        <textarea name="notes" maxLength={NOTES_MAX} disabled={disabled} placeholder={t("places.form.notesExample")}
          value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        <span className="cnt" aria-hidden="true">{formatCount(draft.notes.length, locale)}/{formatCount(NOTES_MAX, locale)}</span>
      </label>
    </>
  );
}
