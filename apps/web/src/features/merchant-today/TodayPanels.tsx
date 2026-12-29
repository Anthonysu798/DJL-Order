// The evidence under the figures: acceptance against target, how fast each order was accepted, where orders came from
// and what sold (TodayPanels), and what was missed or refunded (MissedPanel, which sits under the day's numbers).
"use client";
import type { TodayFigures } from "@maple/contracts";
import { formatCents, formatClock, formatElapsed, formatPercent, useLocale, useT } from "@maple/i18n";
import { CodeDisplay, DotStrip, EmptyState, Gauge, Panel, SegmentedBar } from "@maple/ui";
import { countDelta } from "./delta.ts";
import { TopItems } from "./TopItems.tsx";

interface Props { readonly figures: TodayFigures; readonly timeZone: string; readonly lastWeekDay: string }

/** How many were accepted, against the 95 % a restaurant should keep (specs/08 §4), and how fast each one was. */
function Acceptance({ figures }: { readonly figures: TodayFigures }) {
  const t = useT();
  const locale = useLocale();
  const { now } = figures;
  const ratio = now.accepted / now.decided;
  const slowest = Math.max(180, ...figures.accept_times.map((a) => a.seconds));
  return (
    <Panel className="flex-[7_1_25rem]" title={t("today.charts.acceptTimes")} description={t("today.charts.acceptTimesHint")}>
      <div className="grid items-end gap-8 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Gauge label={t("today.kpi.acceptance")} percent={ratio * 100} display={formatPercent(ratio, locale)} note={`${t("today.kpi.acceptance")} ${now.accepted} / ${now.decided}`}
          tone={ratio >= 0.95 ? "good" : ratio >= 0.9 ? "warning" : "danger"} target={{ percent: 95, label: t("today.charts.target", { value: formatPercent(0.95, locale) }) }} />
        {figures.accept_times.length > 0 ? (
          <DotStrip title={t("today.charts.acceptTimes")} valueLabel={t("today.kpi.acceptTime")} max={slowest} format={(s) => formatElapsed(s * 1000)}
            dots={figures.accept_times.map((a, i) => ({ key: `${a.code}-${i}`, label: a.code, value: a.seconds }))} target={{ value: 120, label: t("today.charts.target", { value: "2:00" }) }} />
        ) : null}
      </div>
    </Panel>
  );
}

function Channels({ figures }: { readonly figures: TodayFigures }) {
  const t = useT();
  const { channels } = figures;
  return (
    <Panel className="flex-[5_1_19rem]" title={t("today.charts.channels")} description={t("today.charts.channelsHint")}>
      <SegmentedBar title={t("today.charts.channels")} valueLabel={t("today.charts.ordersUnit")} segments={[
        { key: "chatgpt", label: t("orders.channel.chatgpt"), value: channels.chatgpt },
        { key: "claude", label: t("orders.channel.claude"), value: channels.claude },
        { key: "web", label: t("orders.channel.web"), value: channels.web },
        ...(channels.other > 0 ? [{ key: "other", label: t("orders.channel.other"), value: channels.other }] : []),
      ]} />
    </Panel>
  );
}

/** A panel alone on its row takes the whole row; two share it 7 to 5. Nothing to show yet: no row at all. */
export function TodayPanels({ figures }: { readonly figures: TodayFigures }) {
  const t = useT();
  const locale = useLocale();
  const { now } = figures;
  if (now.decided === 0 && now.orders === 0 && figures.top_items.length === 0 && !figures.rating) return null;
  return (
    <div className="flex flex-wrap items-stretch gap-4">
      {now.decided > 0 ? <Acceptance figures={figures} /> : null}
      {now.orders > 0 ? <Channels figures={figures} /> : null}
      {figures.top_items.length > 0 ? (
        <Panel className="flex-[1_1_32rem]" title={t("today.charts.topItems")} description={t("today.charts.topItemsHint")}><TopItems items={figures.top_items} /></Panel>
      ) : null}
      {figures.rating ? (
        <Panel className="flex-[1_1_16rem]" title={t("today.rating.title")} description={t("today.rating.hint")}>
          <p className="text-ink"><span className="m-tnum text-3xl font-semibold">{new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(figures.rating.average)}</span> {t("today.rating.of", { count: figures.rating.count })}</p>
        </Panel>
      ) : null}
    </div>
  );
}

export function MissedPanel({ figures, timeZone, lastWeekDay, className }: Props & { readonly className?: string }) {
  const t = useT();
  const locale = useLocale();
  const { now, last_week: before } = figures;
  const refunds = now.refunds_cents === null ? undefined
    : t("today.kpi.refundsLine", { amount: formatCents(now.refunds_cents, locale), delta: countDelta(now.refunds, before.refunds, locale).text, day: lastWeekDay });
  return (
    <Panel title={t("today.charts.missed")} {...(refunds ? { description: refunds } : {})} {...(className ? { className } : {})}>
      {figures.missed.length === 0 ? <EmptyState compact title={t("today.charts.missedNone")} /> : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {figures.missed.slice(0, 6).map((m) => (
            <li key={`${m.code}-${m.at}`} className="flex min-h-12 items-center gap-3 rounded-md bg-sunken px-4 py-1">
              <CodeDisplay code={m.code} size="sm" className="flex-1" />
              <span className="text-ink-muted">{t(`today.charts.reason.${m.reason}`)}</span>
              <span className="m-tnum text-ink-subtle">{formatClock(new Date(m.at), locale, timeZone)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
