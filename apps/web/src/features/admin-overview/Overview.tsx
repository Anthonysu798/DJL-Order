// /admin: the first page after signing in. What waits for a person, then how much is going on, then how it splits.
// The numbers are the live board's (specs/09 §11): counts only, read again every 15 seconds.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { formatClock, formatCount, formatDay, useLocale, useT } from "@maple/i18n";
import { Banner, buttonVariants, PageBody, Panel } from "@maple/ui";
import Image from "next/image";
import Link from "next/link";
import { useLiveNumbers } from "../admin-live/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader } from "../admin-shell/index.ts";
import { ChannelBars, ProblemBars, StageBar } from "./Breakdowns.tsx";
import { Figures } from "./Figures.tsx";
import { NeedsYou, type Queued } from "./NeedsYou.tsx";

export interface OverviewProps { readonly initial: LiveNumbers; readonly queued: Queued; readonly liveStores: number | null }

function Network({ live, queued, liveStores }: { readonly live: LiveNumbers; readonly queued: Queued; readonly liveStores: number | null }) {
  const t = useT();
  const locale = useLocale();
  const busy = live.stores.filter((s) => s.in_flight > 0);
  const rows: readonly (readonly [string, string])[] = [
    ...(liveStores === null ? [] : [[t("staffConsole.overview.network.live"), formatCount(liveStores, locale)] as const]),
    ...(queued.review === null ? [] : [[t("staffConsole.overview.network.review"), formatCount(queued.review, locale)] as const]),
    [t("staffConsole.overview.network.busy"), formatCount(busy.length, locale)],
    [t("staffConsole.overview.network.watching"), t("staffConsole.overview.network.of", { part: formatCount(busy.filter((s) => s.watching).length, locale), whole: formatCount(busy.length, locale) })],
  ];
  return (
    <Panel title={t("staffConsole.overview.network.title")}>
      <div className="flex items-end gap-4">
        <dl className="min-w-0 flex-1 divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><dt className="text-ink-subtle">{label}</dt><dd className="m-tnum font-medium text-ink">{value}</dd></div>
          ))}
        </dl>
        <Image src="/console/canada.webp" alt="" width={96} height={96} className="hidden size-24 shrink-0 mix-blend-multiply sm:block lg:hidden xl:block" />
      </div>
    </Panel>
  );
}

export function Overview({ initial, queued, liveStores }: OverviewProps) {
  const t = useT();
  const locale = useLocale();
  const { live, stale } = useLiveNumbers(initial);
  const time = formatClock(live.server_time, locale, ADMIN_TIME_ZONE);
  return (
    <>
      <AdminHeader title={t("staffConsole.nav.overview")} subtitle={t("staffConsole.overview.when", { day: formatDay(live.server_time, locale, ADMIN_TIME_ZONE), time })}
        actions={<Link href="/admin/live" className={buttonVariants({ variant: "secondary", size: "sm" })}>{t("staffConsole.overview.openLive")}</Link>} />
      <PageBody>
        {stale ? <Banner tone="warning">{t("tools.live.stale", { time })}</Banner> : null}
        <NeedsYou live={live} queued={queued} />
        <Figures live={live} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex min-w-0 flex-col gap-6">
            <StageBar stages={live.stages} />
            <ChannelBars channels={live.channels} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <ProblemBars rows={live.exceptions} />
            <Network live={live} queued={queued} liveStores={liveStores} />
          </div>
        </div>
      </PageBody>
    </>
  );
}
