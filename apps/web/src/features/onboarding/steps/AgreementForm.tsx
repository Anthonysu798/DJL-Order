// Step 8 · Agreement (OWNER). Plain-language summary, fee-payer toggle, checkbox + typed-name signature.
"use client";
import { MERCHANT_AGREEMENT_VERSION, type AgreementStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Field, Icon, TickIcon } from "@maple/ui";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

const POINTS = ["commission", "fee", "prices", "refunds", "data"] as const;

export function AgreementForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const [f, set] = useStepDraft("agreement", { merchantPays: false, accepted: false, name: "" });
  const ok = f.accepted && f.name.trim().length >= 2 && status.store_id !== null;
  const submit = () => {
    if (!ok || !status.store_id) return;
    const body: AgreementStep = { store_id: status.store_id, agreement_version: MERCHANT_AGREEMENT_VERSION, accepted: true, signed_name: f.name.trim(), fee_payer: f.merchantPays ? "MERCHANT" : "CUSTOMER" };
    post("agreement", body);
  };
  return (
    <StepFrame title={t("onboarding.step.agreement")} busy={busy} error={error} notices={notices} onBack={onBack} canContinue={ok} onSubmit={submit}>
      <section className="rounded-md bg-sunken p-5">
        <h3 className="mb-3 text-sm font-semibold text-ink">{t("onboarding.agreement.summary")}</h3>
        <ul className="flex flex-col gap-2.5">
          {POINTS.map((p) => <li key={p} className="flex gap-2.5 text-[15px] text-ink"><Icon icon={TickIcon} size={18} className="mt-0.5 shrink-0 text-accent" />{t(`onboarding.agreement.points.${p}`)}</li>)}
        </ul>
        {/* TODO(product): link the full EN/FR merchant terms once legal publishes them (08 §3 step 8). */}
        <p className="mt-4 text-sm text-ink-subtle">{t("onboarding.agreement.read")} · {MERCHANT_AGREEMENT_VERSION}</p>
      </section>
      <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
        <input type="checkbox" checked={f.merchantPays} onChange={(e) => set({ merchantPays: e.target.checked })} className="size-4 accent-[var(--m-accent)]" />{t("onboarding.agreement.feePayer")}
      </label>
      <label className="flex min-h-11 items-center gap-3 text-[15px] font-medium text-ink">
        <input type="checkbox" checked={f.accepted} onChange={(e) => set({ accepted: e.target.checked })} className="size-4 accent-[var(--m-accent)]" />{t("onboarding.agreement.accept")}
      </label>
      <Field label={t("onboarding.agreement.signature")} autoComplete="name" value={f.name} onChange={(e) => set({ name: e.target.value })} inputClassName="font-display text-lg" />
    </StepFrame>
  );
}
