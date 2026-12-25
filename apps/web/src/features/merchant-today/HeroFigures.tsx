// The day's numbers at the top of the ember panel: orders first and largest, then time to accept, sales, net and
// refunds, each against the same day last week. Money needs MANAGER (null for STAFF), so those columns can be absent.
"use client";
import type { TodayFigures } from "@maple/contracts";
import { formatCents, formatElapsed, useLocale, useT } from "@maple/i18n";
import { ChevronDownIcon, ChevronUpIcon, Icon, RollingNumber } from "@maple/ui";
import { type Delta, percentDelta } from "./delta.ts";

interface Figure { readonly key: string; readonly label: string; readonly value: string; readonly delta: Delta | null; readonly note: string | null }

function Arrow({ delta }: { readonly delta: Delta }) {
  return delta.direction === "flat" ? null : <Icon icon={delta.direction === "up" ? ChevronUpIcon : ChevronDownIcon} size={14} />;
}

export function HeroFigures({ figures, lastWeekDay }: { readonly figures: TodayFigures; readonly lastWeekDay: string }) {
  const t = useT();
  const locale = useLocale();
  const { now, last_week: before } = figures;
  const period = t("today.kpi.vsLastWeek", { day: lastWeekDay });
  // Nothing to compare with (a new store, or closed that day): the figure stands alone.
  const against = (value: number | null, last: number | null) => (value === null || !last ? null : percentDelta(value, last, locale));
  const money = (key: string, label: string, value: number | null, last: number | null, note: string | null): Figure[] =>
    value === null ? [] : [{ key, label, value: formatCents(value, locale), delta: against(value, last), note }];
  const orders = against(now.orders, before.orders);
  const rest: readonly Figure[] = [
    { key: "accept", label: t("today.kpi.acceptTime"), value: now.accept_seconds === null ? "—" : formatElapsed(now.accept_seconds * 1000), delta: against(now.accept_seconds, before.accept_seconds), note: null },
    ...money("sales", t("today.kpi.sales"), now.food_cents, before.food_cents, null),
    ...money("net", t("today.kpi.net"), now.net_cents, before.net_cents, t("today.kpi.netHint")),
    { key: "refunds", label: t("today.kpi.refunds"), value: String(now.refunds), delta: null, note: now.refunds_cents === null ? null : formatCents(now.refunds_cents, locale) },
  ];
  return (
    <div className="@container">
      <div role="group" aria-label={t("today.figures")} className="flex flex-col gap-5 @xl:flex-row @xl:gap-7">
        <div className="shrink-0">
          <p className="text-[15px] font-medium text-ink">{t("today.kpi.orders")}</p>
          <p className="m-figure mt-1 text-[64px] text-ink"><RollingNumber value={String(now.orders)} /></p>
          {orders ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
              <span className="inline-flex items-center gap-0.5 rounded-full bg-ink py-1 pr-2.5 pl-1.5 font-medium text-[#ffe9d6]">
                <Arrow delta={orders} /><span className="m-tnum">{orders.text}</span>
              </span>
              {period}
            </p>
          ) : null}
        </div>
        {/* Each figure is three rows on one shared grid, so values line up when a label wraps. */}
        <div className="-mb-4 grid min-w-0 flex-1 grid-cols-2 gap-x-5 @xl:mb-0 @xl:grid-flow-col @xl:auto-cols-fr @xl:grid-cols-none @xl:grid-rows-[auto_auto_auto] @xl:gap-x-0">
          {rest.map((f) => (
            <div key={f.key} className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1.5 pb-4 @xl:border-l @xl:border-line @xl:pb-0 @xl:pl-5">
              <p className="text-sm text-pretty text-ink-muted">{f.label}</p>
              <p className="m-figure text-[26px] text-ink"><RollingNumber value={f.value} /></p>
              {f.delta ? (
                <p className="flex items-center gap-0.5 text-[13px] font-medium text-ink">
                  <Arrow delta={f.delta} /><span className="m-tnum">{f.delta.text}</span><span className="sr-only"> {period}</span>
                </p>
              ) : f.note ? <p className="text-[13px] text-pretty text-ink-subtle">{f.note}</p> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
