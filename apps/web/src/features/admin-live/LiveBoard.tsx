// What is happening right now (specs/09 §11): the line of orders first, then stores that may need a call beside what is
// broken or turned off, then where today's orders come from. Counts only.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { Banner, PageBody } from "@maple/ui";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { OrderLine } from "./OrderLine.tsx";
import { ChannelTable, StoreTable } from "./LiveTables.tsx";
import { DeliveryCounts, OpenProblems, TurnedOff } from "./LiveAside.tsx";
import { useLiveNumbers } from "./useLiveNumbers.ts";

export function LiveBoard({ initial, theme }: { readonly initial: LiveNumbers; readonly theme: "light" | "dark" | "system" }) {
  const t = useT();
  const locale = useLocale();
  const { live, stale } = useLiveNumbers(initial);
  const time = formatClock(live.server_time, locale, ADMIN_TIME_ZONE);
  return (
    <>
      <AdminHeader title={t("tools.live.title")} subtitle={t("tools.live.updated", { time })} theme={theme} />
      <PageBody>
        {stale ? <Banner tone="warning">{t("tools.live.stale", { time })}</Banner> : null}
        <OrderLine stages={live.stages} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-6">
            <StoreTable stores={live.stores} />
            <ChannelTable channels={live.channels} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <OpenProblems rows={live.exceptions} />
            <DeliveryCounts d={live.deliveries} />
            <TurnedOff rows={live.switches_off} />
          </div>
        </div>
      </PageBody>
    </>
  );
}
