// Steps that mostly point elsewhere: 5 Menu (the editor), 6 Get paid (Stripe Connect, merchant-payments).
"use client";
import { useT } from "@maple/i18n";
import { CheckCircleIcon, Icon, MenuIcon } from "@maple/ui";
import Link from "next/link";
import { PaymentsSetup } from "../../merchant-payments/index.ts";
import { STORE_COOKIE } from "../../merchant-shell/index.ts";
import { StepFrame } from "../StepFrame.tsx";
import type { StepProps } from "./stepProps.ts";

function rememberStore(id: string | null) {
  if (id) document.cookie = `${STORE_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function MenuStep({ status, busy, error, notices, next, onBack }: StepProps) {
  const t = useT();
  const done = status.steps.find((s) => s.key === "menu")?.status === "DONE";
  return (
    <StepFrame title={t("onboarding.step.menu")} intro={t("onboarding.menu.hint")} busy={busy} error={error} notices={notices} onBack={onBack} onSubmit={next} canContinue={done}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/m/menu" onClick={() => rememberStore(status.store_id)}
          className="flex flex-col gap-2 rounded-md border-2 border-accent bg-accent-wash p-4 text-ink hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <Icon icon={MenuIcon} className="text-accent" /><span className="font-semibold">{t("onboarding.menu.build")}</span>
          <span className="text-sm text-ink-muted">{t("onboarding.menu.buildHint")}</span>
        </Link>
        <Link href="/m/menu?import=csv" onClick={() => rememberStore(status.store_id)}
          className="flex flex-col gap-2 rounded-md border border-line bg-surface p-4 text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <span className="font-semibold">{t("onboarding.menu.csv")}</span><span className="text-sm text-ink-muted">{t("onboarding.menu.csvHint")}</span>
        </Link>
        <div aria-disabled className="flex flex-col gap-2 rounded-md bg-sunken p-4 text-ink-subtle">
          <span className="font-semibold text-ink-muted">{t("onboarding.menu.square")}</span><span className="text-sm">{t("onboarding.menu.squareHint")}</span>
        </div>
      </div>
      {done ? <p className="inline-flex items-center gap-2 text-[15px] text-success"><Icon icon={CheckCircleIcon} size={18} />{t("onboarding.stepState.done")}</p> : null}
    </StepFrame>
  );
}

export function PaymentsStep({ status, busy, error, notices, next, onBack }: StepProps) {
  const t = useT();
  return (
    <StepFrame title={t("onboarding.step.payments")} intro={t("onboarding.payments.header")} busy={busy} error={error} notices={notices.filter((n) => n !== "STRIPE_PENDING_M3")} onBack={onBack} onSubmit={next}>
      <PaymentsSetup storeId={status.store_id} />
    </StepFrame>
  );
}
