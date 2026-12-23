// The evidence under the figures: acceptance against target, how fast each order was accepted, what sold,
// and what was missed or refunded.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { formatCents, formatClock, formatElapsed, formatPercent, useLocale, useT } from "@maple/i18n";
import { CodeDisplay, DotStrip, EmptyState, Meter, Panel } from "@maple/ui";
import { countDelta } from "./delta.ts";
import { TopItems } from "./TopItems.tsx";

interface Props { readonly figures: TodayFigures; readonly timeZone: string; readonly lastWeekDay: string }

export function TodayPanels({ figures, timeZone, lastWeekDay }: Props) {
  const t = useT();
  const locale = useLocale();
  const { now, last_week: before } = figures;
  const ratio = now.decided ? now.accepted / now.decided : 0;
  const slowest = Math.max(180, ...figures.accept_times.map((a) => a.seconds));
  const refunds = now.refunds_cents === null ? undefined
    : t("today.kpi.refundsLine", { amount: formatCents(now.refunds_cents, locale), delta: countDelta(now.refunds, before.refunds, locale).text, day: lastWeekDay });
  return (
    <div className="grid gap-8 md:grid-cols-2">
      {now.decided > 0 ? (
        <Panel className="md:col-span-2" title={t("today.charts.acceptTimes")} description={t("today.charts.acceptTimesHint")}>
          <div className="mb-5 max-w-md">
            <Meter label={t("today.kpi.acceptance")} value={Math.round(ratio * 100)} max={100} display={`${formatPercent(ratio, locale)} · ${now.accepted} / ${now.decided}`}
              tone={ratio >= 0.95 ? "good" : ratio >= 0.9 ? "warning" : "danger"} target={{ value: 95, label: t("today.charts.target", { value: formatPercent(0.95, locale) }) }} />
          </div>
          {figures.accept_times.length > 0 ? (
            <DotStrip title={t("today.charts.acceptTimes")} valueLabel={t("today.kpi.acceptTime")} max={slowest} format={(s) => formatElapsed(s * 1000)}
              dots={figures.accept_times.map((a, i) => ({ key: `${a.code}-${i}`, label: a.code, value: a.seconds }))} target={{ value: 120, label: t("today.charts.target", { value: "2:00" }) }} />
          ) : null}
        </Panel>
      ) : null}
      {figures.top_items.length > 0 ? (
        <Panel title={t("today.charts.topItems")} description={t("today.charts.topItemsHint")}><TopItems items={figures.top_items} /></Panel>
      ) : null}
      <Panel title={t("today.charts.missed")} {...(refunds ? { description: refunds } : {})}>
        {figures.missed.length === 0 ? <EmptyState compact title={t("today.charts.missedNone")} /> : (
          <ul className="-my-1 divide-y divide-line text-sm">
            {figures.missed.slice(0, 6).map((m) => (
              <li key={`${m.code}-${m.at}`} className="flex min-h-11 items-center gap-3 py-1">
                <CodeDisplay code={m.code} size="sm" className="flex-1" />
                <span className="text-ink-muted">{t(`today.charts.reason.${m.reason}`)}</span>
                <span className="m-tnum text-ink-subtle">{formatClock(new Date(m.at), locale, timeZone)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
