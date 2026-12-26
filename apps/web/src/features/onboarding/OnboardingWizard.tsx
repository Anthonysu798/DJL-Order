// /onboarding (08 §3): the setup shell, the rail and one step at a time. Every save returns the whole status, which drives the next step.
"use client";
import type { OnboardingStatus, OnboardingStepKey } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { useRouter } from "next/navigation";
import { useState, type ComponentType } from "react";
import { forgetPartner } from "../sign-up-partner/index.ts";
import { ApiFailure, apiCall } from "../api/index.ts";
import { SetupLanguage } from "./language/SetupLanguage.tsx";
import { SetupShell } from "./SetupShell.tsx";
import { StepRail } from "./StepRail.tsx";
import { AgreementForm } from "./steps/AgreementForm.tsx";
import { BusinessForm } from "./steps/BusinessForm.tsx";
import { FulfillmentForm } from "./steps/FulfillmentForm.tsx";
import { HoursForm } from "./steps/HoursForm.tsx";
import { MenuStep, PaymentsStep } from "./steps/InfoSteps.tsx";
import { SubmitStep } from "./steps/SubmitStep.tsx";
import type { PostKey, StepProps } from "./steps/stepProps.ts";
import { StoreForm } from "./steps/StoreForm.tsx";
import type { MessageKey } from "@maple/i18n";

const STEPS: Record<Exclude<OnboardingStepKey, "account">, ComponentType<StepProps>> = {
  business: BusinessForm, store: StoreForm, hours: HoursForm, menu: MenuStep, payments: PaymentsStep,
  fulfillment: FulfillmentForm, agreement: AgreementForm, submit: SubmitStep,
};
const ORDER = Object.keys(STEPS) as (keyof typeof STEPS)[];

function errorKey(code: string): MessageKey {
  if (code === "REVISION_CONFLICT") return "settings.errors.conflict";
  if (code === "UNSAFE_TEXT") return "settings.errors.unsafe";
  if (code === "VALIDATION_FAILED" || code === "LOCATION_NOT_FOUND") return "settings.errors.invalid";
  if (code === "STEP_UP_REQUIRED") return "onboarding.errors.stepUp";
  if (code === "ROLE_NOT_ALLOWED") return "shell.errors.roleNotAllowed";
  if (code === "INVALID_TRANSITION") return "onboarding.errors.locked";
  return "shell.errors.actionFailed";
}

const isSubmitted = (s: OnboardingStatus) => s.store_status === "READY_FOR_REVIEW" || s.store_status === "LIVE";

function firstStep(s: OnboardingStatus): Exclude<OnboardingStepKey, "account"> {
  if (isSubmitted(s)) return "submit";
  return s.next_step && s.next_step !== "account" ? s.next_step : "business";
}

function clearDrafts() {
  try {
    for (const k of Object.keys(window.sessionStorage)) if (k.startsWith("maple.onboarding.")) window.sessionStorage.removeItem(k);
  } catch { /* storage unavailable: nothing to clear */ }
}

export function OnboardingWizard(props: { readonly initial: OnboardingStatus; readonly storeNames: Readonly<Record<string, string>> }) {
  return <SetupLanguage><SetupShell><Wizard {...props} /></SetupShell></SetupLanguage>;
}

function Wizard({ initial, storeNames }: { readonly initial: OnboardingStatus; readonly storeNames: Readonly<Record<string, string>> }) {
  const t = useT();
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [current, setCurrent] = useState<keyof typeof STEPS>(() => firstStep(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitted = isSubmitted(status);
  // After submit every step answers 409, so the wizard stays on the review summary (changes go through Settings).
  const go = (k: OnboardingStepKey) => { if (k !== "account" && (!submitted || k === "submit")) { setError(null); setCurrent(k); window.scrollTo({ top: 0 }); } };
  const idx = ORDER.indexOf(current);
  const advance = () => go(ORDER[Math.min(idx + 1, ORDER.length - 1)] ?? current);

  async function post(key: PostKey, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const next = await apiCall<OnboardingStatus>("POST", `/v1/merchant/onboarding/${key}`, body);
      // Saved answers stay in this tab's session so going Back shows them; they're dropped once the store is submitted.
      if (key === "submit") clearDrafts();
      if (key === "store") forgetPartner(); // it is on the store now
      setStatus(next);
      if (key === "submit" || key === "store") router.refresh();
      if (key !== "submit") advance();
    } catch (e) {
      setError(t(errorKey(e instanceof ApiFailure ? e.code : "INTERNAL")));
    } finally {
      setBusy(false);
    }
  }

  const Step = STEPS[current];
  const storeName = (status.store_id && storeNames[status.store_id]) || "";
  const place = status.steps.find((x) => x.key === current);
  return (
    <div className="mx-auto grid w-full max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 px-3 py-6 sm:px-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:py-10">
      <aside className="min-w-0 lg:sticky lg:top-8 lg:self-start">
        <h1 className="ob-title text-[26px] leading-tight font-semibold tracking-[-0.02em] text-ink">{t("onboarding.title")}</h1>
        <p className="mt-1 mb-5 text-sm text-ink-subtle">{t("onboarding.resume")}</p>
        <StepRail status={status} current={current} onSelect={go} />
      </aside>
      <main id="main" className="min-w-0">
        <p className="mb-3 hidden lg:block"><span className="inline-flex min-h-7 items-center rounded-full bg-[#ffd02e] px-3 text-[13px] font-semibold text-[#0c0b0a] m-tnum">{t("onboarding.stepOf", { n: place?.step ?? idx + 2, total: status.steps.length })}</span></p>
        <div key={current}><Step status={status} busy={busy} error={error} notices={status.notices} post={(k, b) => void post(k, b)} next={advance} onStatus={setStatus}
          storeName={storeName} {...(idx > 0 && !submitted ? { onBack: () => go(ORDER[idx - 1] ?? current) } : {})} /></div>
      </main>
    </div>
  );
}
