// /d — one delivery on a driver's phone (05 §5, DLV-016/017). One thing to do at a time: pick up, then hand over. Big
// targets and short words; the address is on screen only while the driver has the food.
"use client";
import type { DriverDelivery } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Blank, Button, ClockIcon, CodeDisplay, Notice, Skeleton } from "@maple/ui";
import { useEffect, useRef } from "react";
import { useOnline } from "../connectivity/index.ts";
import { PlainHeader } from "../plain-page/index.ts";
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
    <div className="m-plain min-h-dvh">
      <PlainHeader />
      <main id="main" className="mx-auto flex w-full max-w-[480px] flex-col gap-6 px-4 pt-6 pb-16">
        {!online ? <Notice tone="offline">{t("driver.page.offline")}</Notice> : null}
        {notice ? <Notice tone={notice === "closed" ? "info" : "danger"}>{t(`driver.page.${notice}`)}</Notice> : null}
        {state.kind === "loading" ? <Loading /> : null}
        {state.kind === "invalid" ? <div role="status"><Blank icon={ClockIcon} title={<h1>{t("driver.page.invalid.title")}</h1>} body={t("driver.page.invalid.body")} /></div> : null}
        {state.kind === "error" ? (
          <div role="alert"><Blank icon={AlertIcon} title={<h1>{t("driver.page.error.title")}</h1>} body={t("driver.page.error.body")}
            action={<Button variant="primary" size="lg" shape="key" onClick={page.reload}>{t("common.actions.retry")}</Button>} /></div>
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
      {d.test_order ? <Notice tone="warning">{t("driver.page.testOrder")}</Notice> : null}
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
    <section className="flex flex-col gap-3 border-t border-line pt-6">
      <h1 ref={ref} tabIndex={-1} className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-ink outline-none">{t(`driver.page.ended.${key}`)}</h1>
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
