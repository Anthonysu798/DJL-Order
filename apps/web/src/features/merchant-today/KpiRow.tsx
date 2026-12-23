// The headline figures, each with its comparison (numbers only; the evidence sits beside them). Money needs MANAGER.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { formatCents, formatElapsed, formatPercent, useLocale, useT } from "@maple/i18n";
import { StatRow, StatTile } from "@maple/ui";
import { percentDelta } from "./delta.ts";

export function KpiRow({ figures, lastWeekDay }: { readonly figures: TodayFigures; readonly lastWeekDay: string }) {
  const t = useT();
  const locale = useLocale();
  const { now, last_week: before } = figures;
  const period = t("today.kpi.vsLastWeek", { day: lastWeekDay });
  // Nothing to compare with (a new store, or closed that day): the figure stands alone.
  const against = (value: number | null, last: number | null, upIsGood = true) =>
    value === null || !last ? {} : { delta: { ...percentDelta(value, last, locale), upIsGood, period } };
  const money = (label: string, value: number | null, last: number | null, footnote?: string) => value === null ? null : (
    <StatTile compact label={label} value={formatCents(value, locale)} {...against(value, last)} {...(footnote ? { footnote } : {})} />
  );
  return (
    <StatRow>
      <StatTile compact label={t("today.kpi.orders")} value={String(now.orders)} {...against(now.orders, before.orders)} />
      <StatTile compact label={t("today.kpi.acceptTime")} value={now.accept_seconds === null ? "—" : formatElapsed(now.accept_seconds * 1000)}
        {...against(now.accept_seconds, before.accept_seconds, false)} />
      {now.food_cents === null ? (
        <StatTile compact label={t("today.kpi.acceptance")} value={now.decided ? formatPercent(now.accepted / now.decided, locale) : "—"} />
      ) : money(t("today.kpi.sales"), now.food_cents, before.food_cents)}
      {now.net_cents === null ? <StatTile compact label={t("today.kpi.refunds")} value={String(now.refunds)} /> : money(t("today.kpi.net"), now.net_cents, before.net_cents, t("today.kpi.netHint"))}
    </StatRow>
  );
}
