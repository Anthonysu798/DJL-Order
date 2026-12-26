// Step 3 · Your store. Address fields + postal code only (no Places autocomplete until Google keys exist; the
// API geocodes through its Geocoder port). Quebec triggers the POS notice from the server.
"use client";
import { ProvinceWire, type StoreStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { CuisinePicker } from "../../store-settings/index.ts";
import { rememberedPartner } from "../../sign-up-partner/index.ts";
import { storeProblems } from "../fields/checks.ts";
import { SelectField } from "../fields/SelectField.tsx";
import { controlClass, FieldLabel, TextField } from "../fields/TextField.tsx";
import { useChecks } from "../fields/useChecks.ts";
import { slugify, toE164, toPostal } from "../normalize.ts";
import { PlaceNotice } from "../PlaceNotice.tsx";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

type Province = (typeof ProvinceWire.options)[number];
const IDS = { name: "store-name", street: "store-street", city: "store-city", postal: "store-postal", phone: "store-phone", slug: "store-slug" } as const;

export function StoreForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("store", { name: "", street: "", city: "", province: "ON" as Province, postal: "", phone: "", slug: "", description: "", cuisine: [] as string[] });
  const slug = f.slug || slugify(f.name);
  const checks = useChecks(storeProblems(f, slug), IDS);

  function send() {
    const postal = toPostal(f.postal);
    const phone = toE164(f.phone);
    if (!checks.pass() || !postal || !phone || !status.merchant_id) return;
    const partner = status.store_id ? null : rememberedPartner();
    const body: StoreStep = {
      merchant_id: status.merchant_id, ...(partner ? { via: partner } : {}),
      ...(status.store_id ? { store_id: status.store_id, expected_version: status.store_version ?? 0 } : {}),
      name: f.name.trim(), slug, address_line1: f.street.trim(), city: f.city.trim(), province: f.province, postal_code: postal,
      phone_e164: phone, cuisine_tags: f.cuisine, description: f.description.trim() || null,
    };
    post("store", body);
  }

  const field = (k: keyof typeof IDS) => ({ id: IDS[k], error: checks.error(k), ok: checks.ok(k), onBlur: () => { checks.leave(k); } });
  return (
    <StepFrame title={t("onboarding.step.store")} busy={busy} error={error} notices={notices} problems={checks.list} onBack={onBack} onSubmit={send}>
      <TextField {...field("name")} label={t("onboarding.store.name")} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      <TextField {...field("street")} label={t("onboarding.store.street")} autoComplete="address-line1" value={f.street} onChange={(e) => set({ street: e.target.value })} />
      <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,1fr)_9rem_10rem]">
        <TextField {...field("city")} label={t("onboarding.store.city")} autoComplete="address-level2" value={f.city} onChange={(e) => set({ city: e.target.value })} />
        <SelectField id="store-province" label={t("onboarding.store.province")} value={f.province} onChange={(e) => set({ province: e.target.value as Province })}>
          {ProvinceWire.options.map((p) => <option key={p} value={p}>{p}</option>)}
        </SelectField>
        <TextField {...field("postal")} label={t("onboarding.store.postal")} autoComplete="postal-code" value={f.postal} onChange={(e) => set({ postal: e.target.value })} inputClassName="m-tnum uppercase" />
      </div>
      <PlaceNotice province={f.province} city={f.city} />
      {f.province === "QC" && !notices.includes("QUEBEC_POS_REQUIRED") ? <p className="text-sm text-warning">{t("onboarding.store.quebec")}</p> : null}
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField {...field("phone")} label={t("onboarding.store.phone")} type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputClassName="m-tnum" />
        <TextField {...field("slug")} label={t("onboarding.store.slug")} hint={<bdi>{t("onboarding.store.slugHint", { slug: slug || "…" })}</bdi>} value={slug} onChange={(e) => set({ slug: slugify(e.target.value) })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="store-desc" optional>{t("onboarding.store.description")}</FieldLabel>
        <textarea id="store-desc" rows={3} maxLength={300} value={f.description} onChange={(e) => set({ description: e.target.value })} aria-describedby="store-desc-hint"
          className={`${controlClass()} py-2.5`} />
        <p id="store-desc-hint" className="text-sm text-ink-subtle">{t("settings.profile.descriptionHint")}</p>
      </div>
      <CuisinePicker value={f.cuisine} disabled={busy} onChange={(cuisine) => set({ cuisine })} />
    </StepFrame>
  );
}
