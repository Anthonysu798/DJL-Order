// Step 7 · Pickup & delivery. Money typed as dollars, sent as integer cents.
"use client";
import type { FulfillmentStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field } from "@maple/ui";
import { useState } from "react";
import { DeliveryTermsFields, NEW_DELIVERY_TERMS, termsFromForm } from "../../delivery-terms/index.ts";
import { parsePriceToCents } from "../../menu-editor/index.ts";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

export function FulfillmentForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("fulfillment", { pickup: true, instructions: "", prep: 15, accept: 180, min: "0", ...NEW_DELIVERY_TERMS });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function build(): FulfillmentStep | null {
    const min = parsePriceToCents(f.min || "0");
    const delivery = termsFromForm(f);
    const e: Record<string, string> = {};
    if (min === null) e["min"] = t("menu.errors.invalidPrice");
    if (delivery === null) e["fee"] = t("menu.errors.invalidPrice");
    if (!f.pickup && f.mode === "OFF") e["mode"] = t("onboarding.blocker.FULFILLMENT_MODE");
    setErrors(e);
    if (Object.keys(e).length > 0 || min === null || delivery === null || !status.store_id) return null;
    return {
      store_id: status.store_id, expected_version: status.store_version ?? 0, accepts_pickup: f.pickup,
      pickup_instructions: f.instructions.trim() || null, prep_time_minutes: f.prep, accept_timeout_seconds: f.accept, min_order_cents: min,
      delivery,
    };
  }

  const int = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.parseInt(v || String(lo), 10)));
  return (
    <StepFrame title={t("onboarding.step.fulfillment")} intro={t("onboarding.fulfillment.feesNote")} busy={busy} error={error ?? errors["mode"] ?? null}
      notices={notices} onBack={onBack} onSubmit={() => { const b = build(); if (b) post("fulfillment", b); }}>
      <label className="flex min-h-11 items-center gap-3 text-[15px] font-medium text-ink">
        <input type="checkbox" checked={f.pickup} onChange={(e) => set({ pickup: e.target.checked })} className="size-4 accent-[var(--m-accent)]" />{t("onboarding.fulfillment.pickup")}
      </label>
      {f.pickup ? <Field label={t("onboarding.fulfillment.pickupInstructions")} hint={t("settings.profile.pickupHint")} maxLength={200} value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} /> : null}
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label={t("onboarding.fulfillment.prep")} type="number" min={3} max={120} value={f.prep} onChange={(e) => set({ prep: int(e.target.value, 3, 120) })} inputClassName="m-tnum" />
        <Field label={t("onboarding.fulfillment.accept")} type="number" min={60} max={600} step={30} value={f.accept} onChange={(e) => set({ accept: int(e.target.value, 60, 600) })} inputClassName="m-tnum" />
        <Field label={t("onboarding.fulfillment.minOrder")} inputMode="decimal" value={f.min} error={errors["min"]} onChange={(e) => set({ min: e.target.value })} inputClassName="m-tnum" />
      </div>
      <DeliveryTermsFields value={f} set={set} feeError={errors["fee"] ?? null} />
    </StepFrame>
  );
}
