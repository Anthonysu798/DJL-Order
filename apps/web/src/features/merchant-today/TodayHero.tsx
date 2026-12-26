// The one ember panel on Today: the day's numbers (HeroFigures) over when the orders came, hour by hour.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { ColumnChart, cn, Panel } from "@maple/ui";
import { HeroFigures } from "./HeroFigures.tsx";

export function TodayHero({ figures, lastWeekDay, className }: { readonly figures: TodayFigures; readonly lastWeekDay: string; readonly className?: string }) {
  const t = useT();
  const locale = useLocale();
  const hourLabel = (h: number) => new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" }).format(Date.UTC(2026, 0, 1, h));
  const { now, per_hour: hours, last_week_per_hour: usual } = figures;
  const last = usual ?? 0;
  return (
    <Panel tone="ember" className={cn("flex flex-col", className)} bodyClassName="flex flex-1 flex-col gap-6">
      <HeroFigures figures={figures} lastWeekDay={lastWeekDay} />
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
      <div aria-hidden className="flex min-h-28 flex-1 gap-1.5 sm:gap-2">
        {Array.from({ length: 12 }, (_, i) => <span key={i} className={`m-hatch m-arrive flex-1 rounded-[12px] ${i > 7 ? "hidden sm:block" : ""}`} style={{ animationDelay: `${i * 28}ms` }} />)}
      </div>
      <p className="text-[15px] text-ink">{t("today.kpi.quiet")}</p>
    </div>
  );
}
