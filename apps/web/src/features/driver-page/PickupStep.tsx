// Before pickup: which restaurant, whose order, when it is ready, and roughly where it goes. The address is not here
// because the server has not sent it (DLV-016).
"use client";
import type { DriverDelivery } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Button, buttonVariants, CallIcon, Icon } from "@maple/ui";
import { driverApi } from "./driverApi.ts";
import type { DriverPageState } from "./useDriverDelivery.ts";

export interface StepProps { readonly delivery: DriverDelivery; readonly page: DriverPageState; readonly blocked: boolean }

export function PickupStep({ delivery: d, page, blocked }: StepProps) {
  const t = useT();
  const locale = useLocale();
  const when = d.order_ready ? t("driver.page.pickup.ready") : d.ready_at ? t("driver.page.pickup.readyAt", { time: formatClock(d.ready_at, locale, d.store_timezone) }) : null;
  return (
    <section aria-labelledby="step" className="flex flex-col gap-6 border-t border-line pt-6">
      <div>
        <h1 id="step" className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] break-words text-ink">{t(d.order_ready ? "driver.page.pickup.titleReady" : "driver.page.pickup.title", { store: d.store_name })}</h1>
        <p className="mt-1 text-base break-words text-ink-muted">{d.store_address}</p>
        {when ? <p role="status" className="m-tnum mt-2 text-base font-medium text-ink">{when}</p> : null}
      </div>
      <dl className="flex flex-col gap-3 rounded-md border border-line-strong p-4 text-base">
        <div className="text-ink"><dt className="sr-only">{t("driver.page.order", { code: d.short_code })}</dt><dd>{t("driver.page.pickup.items", { count: d.item_count, name: d.customer_label })}</dd></div>
        <div><dt className="text-sm text-ink-subtle">{t("driver.page.pickup.area")}</dt><dd className="font-medium text-ink">{d.area}</dd></div>
      </dl>
      <div className="flex flex-col gap-3">
        <Button variant="primary" size="lg" shape="key" className="w-full" busy={page.busy} disabled={blocked} onClick={() => void page.step(driverApi.pickedUp, (r) => r)}>{t("driver.page.pickup.action")}</Button>
        <p className="text-sm text-ink-muted">{t("driver.page.pickup.areaHint")}</p>
        <a href={`tel:${d.store_phone_e164}`} className={buttonVariants({ variant: "secondary", shape: "key" })}><Icon icon={CallIcon} />{t("driver.page.drop.callStore")}</a>
      </div>
    </section>
  );
}
