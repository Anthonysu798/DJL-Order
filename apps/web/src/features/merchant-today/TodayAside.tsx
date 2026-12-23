// The right-hand column of Today: what is on right now, the hourly line, and where orders came from.
"use client";
import type { BoardOrder, TodayFigures } from "@maple/contracts";
import { useLocale, useT } from "@maple/i18n";
import { AmountRow, cx, HourlyLine, Panel, SegmentedBar } from "@maple/ui";

interface Props { readonly orders: readonly BoardOrder[]; readonly missed: number; readonly figures: TodayFigures | null; readonly lastWeekDay: string }

export function TodayAside({ orders, missed, figures, lastWeekDay }: Props) {
  const t = useT();
  const locale = useLocale();
  const hourLabel = (h: number) => new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" }).format(Date.UTC(2026, 0, 1, h));
  const count = (...status: BoardOrder["status"][]) => orders.filter((o) => status.includes(o.status)).length;
  const rows: ReadonlyArray<{ key: "waiting" | "preparing" | "ready" | "outForDelivery" | "missed"; count: number }> = [
    { key: "waiting", count: count("PLACED") },
    { key: "preparing", count: count("ACCEPTED", "PREPARING") },
    { key: "ready", count: count("READY") },
    { key: "outForDelivery", count: count("OUT_FOR_DELIVERY") },
    { key: "missed", count: missed },
  ];
  const hours = figures?.per_hour ?? [];
  const channels = figures?.channels;
  const last = figures?.last_week_per_hour ?? 0;
  return (
    <aside className="flex min-w-0 flex-col gap-8">
      <Panel title={t("today.service.title")}>
        <dl>
          {rows.map((r) => (
            <AmountRow key={r.key} label={t(`today.service.${r.key}`)}
              value={<span className={cx("font-display text-xl font-medium", r.count === 0 ? "text-ink-subtle" : r.key === "missed" ? "text-danger" : "text-ink")}>{r.count}</span>} />
          ))}
        </dl>
      </Panel>
      {hours.length > 1 ? (
        <Panel title={t("today.charts.perHour")} description={t("today.charts.perHourHint")}>
          <HourlyLine title={t("today.charts.perHour")} valueLabel={t("today.charts.ordersUnit")} nowIndex={hours.length - 1} tickEvery={3}
            data={hours.map((p) => ({ label: hourLabel(p.hour), value: p.orders }))}
            {...(last > 0 ? { reference: { value: last, label: t("today.charts.lastWeek", { day: lastWeekDay, count: last }) } } : {})} />
        </Panel>
      ) : null}
      {channels && figures.now.orders > 0 ? (
        <Panel title={t("today.charts.channels")} description={t("today.charts.channelsHint")}>
          <SegmentedBar title={t("today.charts.channels")} valueLabel={t("today.charts.ordersUnit")} segments={[
            { key: "chatgpt", label: t("orders.channel.chatgpt"), value: channels.chatgpt },
            { key: "claude", label: t("orders.channel.claude"), value: channels.claude },
            { key: "web", label: t("orders.channel.web"), value: channels.web },
            ...(channels.other > 0 ? [{ key: "other", label: t("orders.channel.other"), value: channels.other }] : []),
          ]} />
        </Panel>
      ) : null}
    </aside>
  );
}
