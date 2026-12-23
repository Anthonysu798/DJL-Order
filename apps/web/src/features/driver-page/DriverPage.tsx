// /d — one delivery on a driver's phone (05 §5, DLV-016/017). One thing to do at a time: pick up, then hand over. Big
// targets and short words; the address is on screen only while the driver has the food.
"use client";
import type { DriverDelivery } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Banner, Brand, Button, ClockIcon, CodeDisplay, EmptyState, Skeleton } from "@maple/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { useOnline } from "../connectivity/index.ts";
import { LanguagePicker, MachineDraftedNotice } from "../language-picker/index.ts";
import { DropStep } from "./DropStep.tsx";
import { PickupStep } from "./PickupStep.tsx";
import { ProblemPart } from "./ProblemPart.tsx";
import { isOver, useDriverDelivery, type DriverPageState } from "./useDriverDelivery.ts";

export function DriverPage() {
  const t = useT();
  const online = useOnline();
  const page = useDriverDelivery();
  const { state, notice } = page;
  return (
    <div className="m-sky min-h-dvh">
      <header className="px-3 pt-3">
        <div className="m-glass mx-auto flex w-full max-w-[456px] items-center justify-between gap-3 rounded-full border border-line py-1.5 pr-2 pl-5 shadow-card sm:pl-6"><Brand /><LanguagePicker /></div>
        <MachineDraftedNotice className="mx-auto w-full max-w-[480px] px-4 pt-2" />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-[480px] flex-col gap-5 px-4 pt-5 pb-16">
        {!online ? <Banner tone="offline">{t("driver.page.offline")}</Banner> : null}
        {notice ? <Banner tone={notice === "failed" ? "danger" : "info"}>{t(`driver.page.${notice}`)}</Banner> : null}
        {state.kind === "loading" ? <Loading /> : null}
        {state.kind === "invalid" ? <Box role="status"><EmptyState icon={ClockIcon} title={t("driver.page.invalid.title")} body={t("driver.page.invalid.body")} /></Box> : null}
        {state.kind === "error" ? (
          <Box role="alert"><EmptyState icon={AlertIcon} title={t("driver.page.error.title")} body={t("driver.page.error.body")}
            action={<Button variant="primary" onClick={page.reload}>{t("common.actions.retry")}</Button>} /></Box>
        ) : null}
        {state.kind === "ready" ? <Delivery delivery={state.delivery} page={page} online={online} /> : null}
      </main>
    </div>
  );
}

function Delivery({ delivery: d, page, online }: { readonly delivery: DriverDelivery; readonly page: DriverPageState; readonly online: boolean }) {
  const t = useT();
  const blocked = page.busy || !online;
  return (
    <>
      {d.test_order ? <p role="note" className="rounded-md bg-warning-wash px-4 py-2 text-sm font-semibold text-ink">{t("driver.page.testOrder")}</p> : null}
      <p className="flex items-center justify-between gap-3 text-[15px] text-ink-muted">
        <span className="sr-only">{t("driver.page.order", { code: d.short_code })}</span>
        <CodeDisplay code={d.short_code} />
      </p>
      {isOver(d) ? <Ended delivery={d} /> : d.status === "ASSIGNED" ? <PickupStep delivery={d} page={page} blocked={blocked} /> : <DropStep delivery={d} page={page} blocked={blocked} />}
      {isOver(d) ? null : <ProblemPart delivery={d} page={page} blocked={blocked} />}
    </>
  );
}

function Ended({ delivery: d }: { readonly delivery: DriverDelivery }) {
  const t = useT();
  const key = d.status === "DELIVERED" || d.status === "CANCELED" ? d.status : "NOT_DELIVERED";
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <section className="m-card m-arrive flex flex-col gap-3 p-6">
      <h1 ref={ref} tabIndex={-1} className="font-display text-[36px] leading-[1.05] font-medium text-ink outline-none">{t(`driver.page.ended.${key}`)}</h1>
      <p className="text-base text-ink-muted">{t(key === "DELIVERED" ? "driver.page.ended.body" : "driver.page.ended.callBody")}</p>
      {key === "DELIVERED" ? null : <a href={`tel:${d.store_phone_e164}`} className="w-fit py-2 text-base font-medium text-ink underline underline-offset-4">{t("driver.page.drop.callStore")}</a>}
    </section>
  );
}

function Loading() {
  const t = useT();
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <p role="status" className="sr-only">{t("driver.page.loading")}</p>
      <Skeleton className="h-8 w-1/2" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-24" /><Skeleton className="h-14" />
    </div>
  );
}

function Box({ role, children }: { readonly role: "alert" | "status"; readonly children: ReactNode }) {
  return <div role={role} className="m-card mt-4 px-6">{children}</div>;
}
