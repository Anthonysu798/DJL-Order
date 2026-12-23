// The street-address inputs: visible labels, browser autofill, errors linked to their field (UX-006-5).
"use client";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { PROVINCES, type AddressField, type AddressProvince } from "./addressForm.ts";
import type { AddressFormState } from "./useAddressForm.ts";

const control = "rounded-sm border border-field bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60";

export function AddressFields({ form, disabled = false }: { readonly form: AddressFormState; readonly disabled?: boolean }) {
  const t = useT();
  const { draft, errors, set } = form;
  const err = (f: AddressField) => (errors[f] ? t(`checkout.address.errors.${errors[f]}`) : undefined);
  return (
    <>
      {Object.keys(errors).length > 0 ? <p role="alert" className="text-sm font-medium text-danger">{t("checkout.address.errors.summary")}</p> : null}
      <Field name="line1" label={t("checkout.address.line1")} autoComplete="address-line1" required maxLength={120} disabled={disabled}
        value={draft.line1} onChange={(e) => set({ line1: e.target.value })} error={err("line1")} hint={t("checkout.address.line1Hint")} />
      <Field name="line2" label={t("checkout.address.line2")} autoComplete="address-line2" maxLength={40} disabled={disabled}
        value={draft.line2} onChange={(e) => set({ line2: e.target.value })} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
        <Field name="city" label={t("checkout.address.city")} autoComplete="address-level2" required maxLength={60} disabled={disabled}
          value={draft.city} onChange={(e) => set({ city: e.target.value })} error={err("city")} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="address-province" className="text-sm font-medium text-ink">{t("checkout.address.province")}</label>
          <select id="address-province" name="province" autoComplete="address-level1" disabled={disabled} className={`min-h-11 ${control}`}
            value={draft.province} onChange={(e) => set({ province: e.target.value as AddressProvince })}>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <Field name="postal" label={t("checkout.address.postal")} autoComplete="postal-code" required maxLength={7} disabled={disabled}
          value={draft.postal} onChange={(e) => set({ postal: e.target.value })} error={err("postal")} inputClassName="m-tnum uppercase" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="address-notes" className="text-sm font-medium text-ink">{t("checkout.address.notes")}</label>
        <textarea id="address-notes" name="notes" rows={2} maxLength={400} disabled={disabled} aria-describedby="address-notes-hint"
          value={draft.notes} onChange={(e) => set({ notes: e.target.value })} className={`py-2 ${control}`} />
        <p id="address-notes-hint" className="text-sm text-ink-subtle">{t("checkout.address.notesHint")}</p>
      </div>
    </>
  );
}
