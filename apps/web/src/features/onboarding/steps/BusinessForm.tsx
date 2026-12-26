// Step 2 — business details (MRC-010): legal name, tax numbers, contact. No GST/HST number is allowed but blocks go-live.
"use client";
import type { BusinessStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { businessProblems } from "../fields/checks.ts";
import { SelectField } from "../fields/SelectField.tsx";
import { TextField } from "../fields/TextField.tsx";
import { useChecks } from "../fields/useChecks.ts";
import { toE164, toGst } from "../normalize.ts";
import { useStepDraft } from "../useStepDraft.ts";
import { StepFrame } from "../StepFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const TYPES = ["CORPORATION", "SOLE_PROPRIETORSHIP", "PARTNERSHIP"] as const;
const IDS = { legal: "biz-legal", gst: "biz-gst", bn: "biz-bn", email: "biz-email", phone: "biz-phone" } as const;

export function BusinessForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("business", { legal: "", operating: "", type: "CORPORATION" as (typeof TYPES)[number], bn: "", gst: "", qst: "", email: "", phone: "" });
  const checks = useChecks(businessProblems(f), IDS);

  function send() {
    const phone = toE164(f.phone);
    const gst = toGst(f.gst);
    if (!checks.pass() || !phone || gst === "invalid") return;
    const qst = f.qst.replace(/[\s-]/g, "").toUpperCase();
    const body: BusinessStep = {
      ...(status.merchant_id ? { merchant_id: status.merchant_id } : {}),
      legal_name: f.legal.trim(), operating_name: (f.operating.trim() || f.legal.trim()).slice(0, 80), business_type: f.type,
      business_number: f.bn.replace(/\D/g, "") || null, gst_hst_number: gst, qst_number: qst || null, contact_email: f.email.trim(), contact_phone_e164: phone,
    };
    post("business", body);
  }

  const field = (k: keyof typeof IDS) => ({ id: IDS[k], error: checks.error(k), ok: checks.ok(k), onBlur: () => { checks.leave(k); } });
  return (
    <StepFrame title={t("onboarding.step.business")} busy={busy} error={error} notices={notices} problems={checks.list} onBack={onBack} onSubmit={send}>
      <TextField {...field("legal")} label={t("onboarding.business.legalName")} value={f.legal} onChange={(e) => set({ legal: e.target.value })} autoComplete="organization" />
      <TextField id="biz-operating" optional label={t("onboarding.business.operatingName")} value={f.operating} onChange={(e) => set({ operating: e.target.value })} />
      <SelectField id="biz-type" label={t("onboarding.business.type")} value={f.type} onChange={(e) => set({ type: e.target.value as (typeof TYPES)[number] })}>
        {TYPES.map((x) => <option key={x} value={x}>{t(`onboarding.business.typeOption.${x}`)}</option>)}
      </SelectField>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField {...field("gst")} optional label={t("onboarding.business.gst")} hint={t("onboarding.business.gstHint")} value={f.gst} onChange={(e) => set({ gst: e.target.value })} inputClassName="m-tnum uppercase" />
        <TextField {...field("bn")} optional label={t("onboarding.business.bn")} hint={t("onboarding.business.bnHint")} inputMode="numeric" value={f.bn} onChange={(e) => set({ bn: e.target.value })} inputClassName="m-tnum" />
        <TextField id="biz-qst" optional label={t("onboarding.business.qst")} hint={t("onboarding.business.qstHint")} value={f.qst} onChange={(e) => set({ qst: e.target.value })} inputClassName="m-tnum uppercase" />
      </div>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField {...field("email")} label={t("onboarding.business.contactEmail")} type="email" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
        <TextField {...field("phone")} label={t("onboarding.business.contactPhone")} type="tel" autoComplete="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputClassName="m-tnum" />
      </div>
    </StepFrame>
  );
}
