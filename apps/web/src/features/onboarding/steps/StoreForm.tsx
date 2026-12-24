// Step 3 · Your store. Address fields + postal code only (no Places autocomplete until Google keys exist; the
// API geocodes through its Geocoder port). Quebec triggers the POS notice from the server.
"use client";
import { ProvinceWire, type StoreStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useState } from "react";
import { CuisinePicker } from "../../store-settings/index.ts";
import { rememberedPartner } from "../../sign-up-partner/index.ts";
import { slugify, toE164, toPostal } from "../normalize.ts";
import { PlaceNotice } from "../PlaceNotice.tsx";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

const selectCls = "min-h-12 rounded-sm border border-line bg-surface px-3 text-[15px] text-ink hover:border-line-strong";
type Province = (typeof ProvinceWire.options)[number];

export function StoreForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("store", { name: "", street: "", city: "", province: "ON" as Province, postal: "", phone: "", slug: "", description: "", cuisine: [] as string[] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const slug = f.slug || slugify(f.name);

  function build(): StoreStep | null {
    const e: Record<string, string> = {};
    const postal = toPostal(f.postal);
    const phone = toE164(f.phone);
    if (f.name.trim().length < 2) e["name"] = t("onboarding.field.required");
    if (f.street.trim().length < 3) e["street"] = t("onboarding.field.required");
    if (f.city.trim().length < 2) e["city"] = t("onboarding.field.required");
    if (!postal) e["postal"] = t("onboarding.field.invalid");
    if (!phone) e["phone"] = t("onboarding.field.invalid");
    if (slug.length < 3) e["slug"] = t("onboarding.field.invalid");
    setErrors(e);
    if (Object.keys(e).length > 0 || !postal || !phone || !status.merchant_id) return null;
    const partner = status.store_id ? null : rememberedPartner();
    return {
      merchant_id: status.merchant_id, ...(partner ? { via: partner } : {}),
      ...(status.store_id ? { store_id: status.store_id, expected_version: status.store_version ?? 0 } : {}),
      name: f.name.trim(), slug, address_line1: f.street.trim(), city: f.city.trim(), province: f.province, postal_code: postal,
      phone_e164: phone, cuisine_tags: f.cuisine, description: f.description.trim() || null,
    };
  }

  return (
    <StepFrame title={t("onboarding.step.store")} busy={busy} error={error} notices={notices} onBack={onBack}
      onSubmit={() => { const body = build(); if (body) post("store", body); }}>
      <Field label={t("onboarding.store.name")} required value={f.name} error={errors["name"]} onChange={(e) => set({ name: e.target.value })} />
      <Field label={t("onboarding.store.street")} autoComplete="address-line1" value={f.street} error={errors["street"]} onChange={(e) => set({ street: e.target.value })} />
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
        <Field label={t("onboarding.store.city")} autoComplete="address-level2" value={f.city} error={errors["city"]} onChange={(e) => set({ city: e.target.value })} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="store-province" className="text-sm font-medium text-ink">{t("onboarding.store.province")}</label>
          <select id="store-province" className={selectCls} value={f.province} onChange={(e) => set({ province: e.target.value as Province })}>
            {ProvinceWire.options.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <Field label={t("onboarding.store.postal")} autoComplete="postal-code" value={f.postal} error={errors["postal"]} onChange={(e) => set({ postal: e.target.value })} inputClassName="m-tnum uppercase" />
      </div>
      <PlaceNotice province={f.province} city={f.city} />
      {f.province === "QC" && !notices.includes("QUEBEC_POS_REQUIRED") ? <p className="text-sm text-warning">{t("onboarding.store.quebec")}</p> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("onboarding.store.phone")} type="tel" value={f.phone} error={errors["phone"]} onChange={(e) => set({ phone: e.target.value })} inputClassName="m-tnum" />
        <Field label={t("onboarding.store.slug")} hint={t("onboarding.store.slugHint", { slug: slug || "…" })} value={slug} error={errors["slug"]}
          onChange={(e) => set({ slug: slugify(e.target.value) })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="store-desc" className="text-sm font-medium text-ink">{t("onboarding.store.description")}</label>
        <textarea id="store-desc" rows={3} maxLength={300} value={f.description} onChange={(e) => set({ description: e.target.value })} aria-describedby="store-desc-hint"
          className="rounded-sm border border-field bg-surface px-3 py-2 text-[15px] text-ink hover:border-line-strong" />
        <p id="store-desc-hint" className="text-sm text-ink-subtle">{t("settings.profile.descriptionHint")}</p>
      </div>
      <CuisinePicker value={f.cuisine} disabled={busy} onChange={(cuisine) => set({ cuisine })} />
    </StepFrame>
  );
}
