// The one ember panel on Today: how many orders came in, against the same day last week, and when they came.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { ChevronDownIcon, ChevronUpIcon, ColumnChart, cn, Icon, Panel, RollingNumber } from "@maple/ui";
import { percentDelta } from "./delta.ts";

export function TodayHero({ figures, lastWeekDay, className }: { readonly figures: TodayFigures; readonly lastWeekDay: string; readonly className?: string }) {
  const t = useT();
  const locale = useLocale();
  const hourLabel = (h: number) => new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" }).format(Date.UTC(2026, 0, 1, h));
  const { now, last_week: before, per_hour: hours, last_week_per_hour: usual } = figures;
  const delta = before.orders ? percentDelta(now.orders, before.orders, locale) : null;
  const last = usual ?? 0;
  return (
    <Panel tone="ember" className={cn("flex flex-col", className)} bodyClassName="flex flex-1 flex-col gap-6 md:flex-row md:items-stretch">
      <div className="flex shrink-0 flex-col justify-between gap-6 md:w-[200px]">
        <p className="text-[15px] font-medium text-ink">{t("today.kpi.orders")}</p>
        <div className="flex flex-col gap-3">
          <p className="m-figure text-[96px] text-ink sm:text-[120px]"><RollingNumber value={String(now.orders)} /></p>
          {delta ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
              <span className="inline-flex items-center gap-0.5 rounded-full bg-ink py-1 pr-2.5 pl-1.5 font-medium text-[#ffe9d6]">
                {delta.direction === "flat" ? null : <Icon icon={delta.direction === "up" ? ChevronUpIcon : ChevronDownIcon} size={14} />}
                <span className="m-tnum">{delta.text}</span>
              </span>
              {t("today.kpi.vsLastWeek", { day: lastWeekDay })}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-end">
        {hours.length > 1 ? (
          <ColumnChart title={t("today.charts.perHour")} valueLabel={t("today.charts.ordersUnit")} height={236} tickEvery={hours.length > 12 ? 3 : 2} highlightIndex={hours.length - 1}
            data={hours.map((p) => ({ label: hourLabel(p.hour), value: p.orders }))}
            {...(last > 0 ? { reference: { value: last, label: t("today.charts.lastWeek", { day: lastWeekDay, count: last }) } } : {})} />
        ) : now.orders === 0 ? <QuietHours /> : null}
      </div>
    </Panel>
  );
}

/** Before the first order: hatched hours, because hatching means "not yet" everywhere in the app (docs/DESIGN.md). */
function QuietHours() {
  const t = useT();
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div aria-hidden className="flex min-h-24 flex-1 gap-1.5 sm:gap-2">
        {Array.from({ length: 12 }, (_, i) => <span key={i} className={`m-hatch m-arrive flex-1 rounded-[12px] ${i > 7 ? "hidden sm:block" : ""}`} style={{ animationDelay: `${i * 28}ms` }} />)}
      </div>
      <p className="text-[15px] text-ink">{t("today.kpi.quiet")}</p>
    </div>
  );
}
