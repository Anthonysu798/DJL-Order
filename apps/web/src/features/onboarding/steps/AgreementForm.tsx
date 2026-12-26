// Step 8 · Agreement (OWNER). Plain-language summary, fee-payer choice, an unticked "I agree" and a typed-name signature.
"use client";
import { MERCHANT_AGREEMENT_VERSION, type AgreementStep } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Icon, TickIcon } from "@maple/ui";
import { agreementProblems } from "../fields/checks.ts";
import { CheckCard } from "../fields/Choices.tsx";
import { TextField } from "../fields/TextField.tsx";
import { useChecks } from "../fields/useChecks.ts";
import { useSetupLanguage } from "../language/SetupLanguage.tsx";
import { StepFrame } from "../StepFrame.tsx";
import { useStepDraft } from "../useStepDraft.ts";
import type { StepProps } from "./stepProps.ts";

const POINTS = ["commission", "fee", "prices", "refunds", "data"] as const;
const IDS = { accepted: "agree-accept", name: "agree-name" } as const;

export function AgreementForm({ status, busy, error, notices, post, onBack }: StepProps) {
  const t = useT();
  const { code } = useSetupLanguage();
  const [f, set] = useStepDraft("agreement", { merchantPays: false, accepted: false, name: "" });
  const checks = useChecks(agreementProblems(f), IDS);
  const submit = () => {
    if (!checks.pass() || !status.store_id) return;
    const body: AgreementStep = { store_id: status.store_id, agreement_version: MERCHANT_AGREEMENT_VERSION, accepted: true, signed_name: f.name.trim(), fee_payer: f.merchantPays ? "MERCHANT" : "CUSTOMER" };
    post("agreement", body);
  };
  return (
    <StepFrame title={t("onboarding.step.agreement")} busy={busy} error={error} notices={notices} problems={checks.list} onBack={onBack} canContinue={status.store_id !== null} onSubmit={submit}>
      <section className="rounded-sm border border-line bg-sunken p-5">
        <h3 className="mb-3 text-sm font-semibold text-ink">{t("onboarding.agreement.summary")}</h3>
        <ul className="flex flex-col gap-2.5">
          {POINTS.map((p) => (
            <li key={p} className="flex gap-2.5 text-[15px] text-ink">
              <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#ffd02e] text-[#0c0b0a]"><Icon icon={TickIcon} size={14} strokeWidth={2.4} /></span>
              {t(`onboarding.agreement.points.${p}`)}
            </li>
          ))}
        </ul>
        {/* TODO(product): link the full EN/FR merchant terms once legal publishes them (08 §3 step 8). Until then this line
            names terms nobody can open, so no restaurant should sign for real (DECISIONS-LOG 2026-12-24, legal review B1). */}
        <p className="mt-4 text-sm text-ink-subtle">{t("onboarding.agreement.read")} · {MERCHANT_AGREEMENT_VERSION}</p>
        {code === "en-CA" ? null : <p className="mt-1 text-sm text-ink-subtle">{t("onboarding.agreement.official")}</p>}
      </section>
      <CheckCard id="agree-fee" checked={f.merchantPays} onChange={(merchantPays) => set({ merchantPays })} title={t("onboarding.agreement.feePayer")} />
      <CheckCard id={IDS.accepted} checked={f.accepted} onChange={(accepted) => set({ accepted })} onLeave={() => { checks.leave("accepted"); }} error={checks.error("accepted")} title={t("onboarding.agreement.accept")} />
      <TextField id={IDS.name} label={t("onboarding.agreement.signature")} autoComplete="name" value={f.name} error={checks.error("name")} ok={checks.ok("name")}
        onBlur={() => { checks.leave("name"); }} onChange={(e) => set({ name: e.target.value })} inputClassName="text-lg font-medium" />
    </StepFrame>
  );
}
