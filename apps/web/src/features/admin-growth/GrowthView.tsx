// /admin/growth: this month's money, invitations waiting for a person, what we owe restaurants, who was stopped, and the offer.
// Every amount and every decision is the server's.
"use client";
import type { AdminGrowth, ReferralFunnel } from "@maple/contracts";
import { formatCents, formatCount, useLocale, useT } from "@maple/i18n";
import { PageBody, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { AdminHeader, FigureStrip, type Figure } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { OfferPanel } from "./OfferPanel.tsx";
import { ProposalList } from "./ProposalList.tsx";
import { ReferralFunnelPanel } from "./ReferralFunnel.tsx";
import { ReviewList } from "./ReviewList.tsx";
import { StoppedList } from "./StoppedList.tsx";
import { StoreDebts } from "./StoreDebts.tsx";

function useMonthName(month: string): string {
  const locale = useLocale();
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
}

/** Amounts as the server sent them; the only thing counted here is how many invitations wait. */
function useFigures(data: AdminGrowth): readonly Figure[] {
  const t = useT();
  const locale = useLocale();
  const month = useMonthName(data.month.month);
  return [
    { label: t("growthConsole.month", { month }), value: formatCents(data.month.used_cents, locale), note: t("growthConsole.ofLimit", { limit: formatCents(data.month.limit_cents, locale) }) },
    { label: t("growthConsole.reviews.title"), value: formatCount(data.reviews.length, locale) },
    { label: t("growthConsole.outstanding"), value: formatCents(data.outstanding_cents, locale) },
    { label: t("growthConsole.held"), value: formatCents(data.held_cents, locale) },
  ];
}

/** The month's limit as one flat bar, and whether earning and spending are on. The bar only shows a share; the amounts beside it are the server's. */
function Month({ data }: { readonly data: AdminGrowth }) {
  const t = useT();
  const locale = useLocale();
  const m = data.month;
  const money = (c: number) => formatCents(c, locale);
  const share = Math.min(100, (m.used_cents / Math.max(1, m.limit_cents)) * 100);
  const month = useMonthName(m.month);
  const row = (label: string, on: boolean) => (
    <div className="flex items-center justify-between gap-3 py-2 text-[15px]"><dt className="text-ink-subtle">{label}</dt><dd><StatusChip tone={on ? "success" : "neutral"}>{t(on ? "growthConsole.on" : "growthConsole.off")}</StatusChip></dd></div>
  );
  return (
    <Panel title={t("growthConsole.month", { month })}>
      <p className="m-tnum flex flex-wrap items-baseline gap-x-2 text-ink"><span className="font-display text-[28px] leading-9 font-medium">{money(m.used_cents)}</span><span className="text-[15px] text-ink-subtle">{t("growthConsole.ofLimit", { limit: money(m.limit_cents) })}</span></p>
      <span aria-hidden className="mt-3 block h-2 overflow-hidden rounded-full bg-fill"><span className="block h-full min-w-1 rounded-full bg-ink" style={{ width: `${share}%` }} /></span>
      {m.waiting_cents > 0 ? <p className="mt-3 text-sm text-ink-subtle">{t("growthConsole.waiting", { amount: money(m.waiting_cents) })}</p> : null}
      <dl className="mt-4 divide-y divide-line border-t border-line">{row(t("growthConsole.earning"), data.earning_on)}{row(t("growthConsole.spending"), data.spending_on)}</dl>
      <p className="mt-2 text-sm text-ink-subtle">{t("growthConsole.switches")}</p>
    </Panel>
  );
}

/** `funnel`: null when that read failed; the section then says so and offers to try again, and the rest of the page works. */
export function GrowthView({ initial, funnel }: { readonly initial: AdminGrowth; readonly funnel: ReferralFunnel | null }) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [changes, setChanges] = useState(0);
  const reload = () => { apiCall<AdminGrowth>("GET", "/v1/admin/growth").then(setData, () => undefined); };
  const part = { data, onChanged: (next: AdminGrowth) => { setData(next); setChanges((n) => n + 1); }, onStale: reload };
  const figures = useFigures(data);
  return (
    <>
      <AdminHeader title={t("growthConsole.title")} subtitle={t("growthConsole.lead")} />
      <PageBody>
        <FigureStrip figures={figures} />
        <ReferralFunnelPanel initial={funnel} changes={changes} />
        <ProposalList {...part} />
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ReviewList {...part} />
          <Month data={data} />
        </div>
        <StoreDebts {...part} />
        <div className="grid items-start gap-6 xl:grid-cols-2"><OfferPanel {...part} /><StoppedList {...part} /></div>
      </PageBody>
    </>
  );
}
