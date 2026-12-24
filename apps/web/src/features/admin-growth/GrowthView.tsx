// /admin/growth: this month's money, invitations waiting for a person, what we owe restaurants, who was stopped, and the offer.
// Every amount and every decision is the server's.
"use client";
import type { AdminGrowth } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AmountRow, PageBody, Panel, StatusChip } from "@maple/ui";
import { useState } from "react";
import { AdminHeader } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";
import { OfferPanel } from "./OfferPanel.tsx";
import { ProposalList } from "./ProposalList.tsx";
import { ReviewList } from "./ReviewList.tsx";
import { StoppedList } from "./StoppedList.tsx";
import { StoreDebts } from "./StoreDebts.tsx";

function Month({ data }: { readonly data: AdminGrowth }) {
  const t = useT();
  const locale = useLocale();
  const m = data.month;
  const money = (c: number) => formatCents(c, locale);
  const name = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${m.month}-15T00:00:00Z`));
  return (
    <Panel tone="ember">
      <p className="text-[15px] font-medium text-ink">{t("growthConsole.month", { month: name })}</p>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-3 text-ink"><span className="m-figure text-[64px]">{money(m.used_cents)}</span><span className="m-tnum text-lg">{t("growthConsole.ofLimit", { limit: money(m.limit_cents) })}</span></p>
      <span aria-hidden className="m-hatch mt-6 block h-3.5 rounded-full"><span className="m-grow-x block h-full min-w-1 rounded-full bg-ink" style={{ width: `${Math.min(100, (m.used_cents / Math.max(1, m.limit_cents)) * 100)}%` }} /></span>
      {m.waiting_cents > 0 ? <p className="mt-4 text-[15px] text-ink">{t("growthConsole.waiting", { amount: money(m.waiting_cents) })}</p> : null}
    </Panel>
  );
}

export function GrowthView({ initial }: { readonly initial: AdminGrowth }) {
  const t = useT();
  const locale = useLocale();
  const [data, setData] = useState(initial);
  const reload = () => { apiCall<AdminGrowth>("GET", "/v1/admin/growth").then(setData, () => undefined); };
  const part = { data, onChanged: setData, onStale: reload };
  const chip = (on: boolean) => <StatusChip tone={on ? "success" : "neutral"}>{t(on ? "growthConsole.on" : "growthConsole.off")}</StatusChip>;
  return (
    <>
      <AdminHeader title={t("growthConsole.title")} />
      <PageBody>
        <p className="-mt-3 max-w-prose text-[15px] text-ink-muted">{t("growthConsole.lead")}</p>
        <ProposalList {...part} />
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ReviewList {...part} />
          <div className="grid gap-4">
            <Month data={data} />
            <Panel>
              <dl>
                <AmountRow label={t("growthConsole.outstanding")} value={formatCents(data.outstanding_cents, locale)} />
                <AmountRow label={t("growthConsole.held")} value={formatCents(data.held_cents, locale)} />
              </dl>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] text-ink">
                <span className="flex items-center gap-2">{t("growthConsole.earning")} {chip(data.earning_on)}</span>
                <span className="flex items-center gap-2">{t("growthConsole.spending")} {chip(data.spending_on)}</span>
              </div>
              <p className="mt-2 text-sm text-ink-subtle">{t("growthConsole.switches")}</p>
            </Panel>
          </div>
        </div>
        <StoreDebts {...part} />
        <div className="grid items-start gap-4 xl:grid-cols-2"><OfferPanel {...part} /><StoppedList {...part} /></div>
      </PageBody>
    </>
  );
}
