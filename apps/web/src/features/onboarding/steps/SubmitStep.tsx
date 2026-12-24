// Step 9 Test & submit (specs/08 §3): verify the store phone, try a practice order, see what is left, submit. The phone
// and the practice order can also be finished while DJL Order reviews the store.
"use client";
import type { OnboardingStatus } from "@maple/contracts";
import { formatDay, useLocale, useT } from "@maple/i18n";
import { AlertIcon, Banner, CheckCircleIcon, Icon } from "@maple/ui";
import { apiCall } from "../../api/index.ts";
import { PracticeOrder } from "../../order-board/index.ts";
import { PermitsPanel } from "../../store-permits/index.ts";
import { PhoneCheck } from "../PhoneCheck.tsx";
import { StepFrame } from "../StepFrame.tsx";
import type { StepProps } from "./stepProps.ts";

export function SubmitStep({ status, busy, error, notices, post, onBack, storeName, onStatus }: StepProps) {
  const t = useT();
  const locale = useLocale();
  const id = status.store_id;
  const submitted = status.store_status === "READY_FOR_REVIEW" || status.store_status === "LIVE";
  const practiced = !status.blockers.includes("TEST_ORDER");
  const waitUntil = status.review?.reapply_after ?? null;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const submit = () => { if (id && !submitted) post("submit", { store_id: id, expected_version: status.store_version ?? 0 }); };
  const finish = () => {
    if (id) apiCall<OnboardingStatus>("POST", "/v1/merchant/onboarding/practice-order", { store_id: id }).then(onStatus, () => undefined); // not saved: the checklist still lists it
  };
  return (
    <StepFrame title={t("onboarding.step.submit")} busy={busy} error={error} notices={notices.filter((n) => n !== "PHONE_VERIFICATION_PENDING")} onBack={onBack} onSubmit={submit}
      finished={submitted} canContinue={waitUntil === null || Date.parse(waitUntil) <= Date.now()} continueLabel={t("onboarding.submit.action")}>
      {submitted ? (
        <p role="status" className="flex items-center gap-2.5 rounded-md bg-success-wash px-4 py-3 text-[15px] font-medium text-success">
          <Icon icon={CheckCircleIcon} size={20} />{t("onboarding.submit.submitted", { store: storeName })}
        </p>
      ) : null}
      {status.review ? (
        <Banner tone="warning">
          <p className="font-medium">{t(waitUntil ? "onboarding.review.rejected" : "onboarding.review.changes")}</p>
          <p className="mt-1 whitespace-pre-line">{status.review.note}</p>
          {waitUntil ? <p className="mt-1">{t("onboarding.review.wait", { date: formatDay(new Date(waitUntil), locale, timeZone) })}</p> : null}
        </Banner>
      ) : null}
      {id ? <PhoneCheck storeId={id} verified={!status.blockers.includes("PHONE")} onStatus={onStatus} /> : null}
      {id ? (
        <section className="flex flex-col gap-3 border-t border-line pt-4">
          <div>
            <h3 className="text-[15px] font-semibold text-ink">{t("safety.permit.title")}</h3>
            <p className="mt-1 text-sm text-ink-muted">{t("safety.permit.body")}</p>
          </div>
          <PermitsPanel storeId={id} isOwner />
        </section>
      ) : null}
      <section className="flex flex-col gap-3 border-t border-line pt-4">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{t("onboarding.submit.testTitle")}</h3>
          <p className="mt-1 text-sm text-ink-muted">{t("onboarding.submit.testBody")}</p>
        </div>
        {practiced ? <p className="inline-flex items-center gap-2 text-[15px] font-medium text-success"><Icon icon={CheckCircleIcon} size={18} />{t("onboarding.submit.testDone")}</p> : null}
        {id ? <PracticeOrder timeZone={timeZone} done={practiced} onFinished={finish} /> : null}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-ink">{status.blockers.length === 0 ? t("onboarding.submit.ready") : t("onboarding.submit.checklist")}</h3>
        <ul className="flex flex-col gap-1.5">
          {status.blockers.map((b) => <li key={b} className="flex items-center gap-2 text-[15px] text-ink"><Icon icon={AlertIcon} size={17} className="text-warning" />{t(`onboarding.blocker.${b}`)}</li>)}
        </ul>
      </section>
    </StepFrame>
  );
}
