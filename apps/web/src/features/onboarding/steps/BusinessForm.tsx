// Step 2 · Your business (08 §3). Numbers are cleaned before sending; a blank GST/HST number is allowed but flagged.
"use client";
import type { BusinessStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useState } from "react";
import { toE164, toGst } from "../normalize.ts";
import { useStepDraft } from "../useStepDraft.ts";
import { StepFrame } from "../StepFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const TYPES = ["CORPORATION", "SOLE_PROPRIETORSHIP", "PARTNERSHIP"] as const;
const selectCls = "min-h-11 rounded-sm border border-line bg-surface px-3 text-[15px] text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function BusinessForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("business", { legal: "", operating: "", type: "CORPORATION" as (typeof TYPES)[number], bn: "", gst: "", qst: "", email: "", phone: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function build(): BusinessStep | null {
    const e: Record<string, string> = {};
    const phone = toE164(f.phone);
    const gst = toGst(f.gst);
    const bn = f.bn.replace(/\D/g, "");
    if (f.legal.trim().length < 2) e["legal"] = t("onboarding.field.required");
    if (!phone) e["phone"] = t("onboarding.field.invalid");
    if (gst === "invalid") e["gst"] = t("onboarding.business.gstHint");
    if (bn && bn.length !== 9) e["bn"] = t("onboarding.field.invalid");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e["email"] = t("onboarding.field.invalid");
    setErrors(e);
    if (Object.keys(e).length > 0 || !phone || gst === "invalid") return null;
    const qst = f.qst.replace(/[\s-]/g, "").toUpperCase();
    return {
      ...(status.merchant_id ? { merchant_id: status.merchant_id } : {}),
      legal_name: f.legal.trim(), operating_name: (f.operating.trim() || f.legal.trim()).slice(0, 80), business_type: f.type,
      business_number: bn || null, gst_hst_number: gst, qst_number: qst || null, contact_email: f.email.trim(), contact_phone_e164: phone,
    };
  }

  return (
    <StepFrame title={t("onboarding.step.business")} busy={busy} error={error} notices={notices} onBack={onBack}
      onSubmit={() => { const body = build(); if (body) post("business", body); }}>
      <Field label={t("onboarding.business.legalName")} required value={f.legal} error={errors["legal"]} onChange={(e) => set({ legal: e.target.value })} autoComplete="organization" />
      <Field label={t("onboarding.business.operatingName")} value={f.operating} onChange={(e) => set({ operating: e.target.value })} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="biz-type" className="text-sm font-medium text-ink">{t("onboarding.business.type")}</label>
        <select id="biz-type" className={selectCls} value={f.type} onChange={(e) => set({ type: e.target.value as (typeof TYPES)[number] })}>
          {TYPES.map((x) => <option key={x} value={x}>{t(`onboarding.business.typeOption.${x}`)}</option>)}
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("onboarding.business.gst")} hint={t("onboarding.business.gstHint")} value={f.gst} error={errors["gst"]} onChange={(e) => set({ gst: e.target.value })} inputClassName="m-tnum uppercase" />
        <Field label={t("onboarding.business.bn")} hint={t("onboarding.business.bnHint")} inputMode="numeric" value={f.bn} error={errors["bn"]} onChange={(e) => set({ bn: e.target.value })} inputClassName="m-tnum" />
        <Field label={t("onboarding.business.qst")} hint={t("onboarding.business.qstHint")} value={f.qst} onChange={(e) => set({ qst: e.target.value })} inputClassName="m-tnum uppercase" />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("onboarding.business.contactEmail")} type="email" autoComplete="email" value={f.email} error={errors["email"]} onChange={(e) => set({ email: e.target.value })} />
        <Field label={t("onboarding.business.contactPhone")} type="tel" autoComplete="tel" value={f.phone} error={errors["phone"]} onChange={(e) => set({ phone: e.target.value })} inputClassName="m-tnum" />
      </div>
    </StepFrame>
  );
}
