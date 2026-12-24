// What DJL Order owes the restaurant for credits its customers used, this month (M11 §4.3, EC-264). The same sums are at the end of
// the monthly statement.
"use client";
import type { StoreCredits } from "@maple/contracts";
import { formatCents, formatDay, useLocale, useT } from "@maple/i18n";
import { AmountRow, Banner, Button, Panel, Skeleton } from "@maple/ui";
import { useStore } from "../merchant-shell/index.ts";
import { useRead } from "./useRead.ts";

function Sums({ c }: { readonly c: StoreCredits }) {
  const t = useT();
  const locale = useLocale();
  const { store } = useStore();
  const money = (cents: number) => formatCents(cents, locale);
  const signed = (cents: number) => formatCents(cents, locale, { signed: true });
  const month = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${c.month}-15T00:00:00Z`));
  if ([c.used_cents, c.opening_cents, c.owed_cents, c.repaid_cents, c.paid_out_cents, c.balance_cents].every((x) => x === 0) && c.payments.length === 0) return <p className="text-[15px] text-ink-muted">{t("growth.store.none")}</p>;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm font-medium text-ink">{t("growth.store.month", { month })}</p>
        <dl className="mt-1">
          <AmountRow label={t("growth.store.used")} value={money(c.used_cents)} />
          <AmountRow label={t("growth.store.opening")} value={money(c.opening_cents)} />
          <AmountRow label={t("growth.store.owed")} value={signed(c.owed_cents)} />
          <AmountRow label={t("growth.store.repaid")} value={signed(-c.repaid_cents)} />
          {c.paid_out_cents !== 0 ? <AmountRow label={t("growth.store.paidOut")} value={signed(-c.paid_out_cents)} /> : null}
          <AmountRow strong label={t(c.balance_cents < 0 ? "growth.store.ahead" : "growth.store.balance")} value={money(Math.abs(c.balance_cents))} />
        </dl>
        {c.balance_cents < 0 ? <p className="mt-2 text-sm text-ink-subtle">{t("growth.store.aheadNote")}</p> : null}
      </div>
      {c.payments.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-ink">{t("growth.store.payments")}</p>
          <dl className="mt-1 divide-y divide-line">{c.payments.map((p) => <AmountRow key={`${p.at}-${p.cents}`} label={formatDay(p.at, locale, store.timeZone)} note={p.note} value={money(p.cents)} />)}</dl>
        </div>
      ) : null}
    </div>
  );
}

export function StoreCreditsPanel({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const { state, retry } = useRead<StoreCredits>(`/v1/merchant/stores/${storeId}/credits`);
  return (
    <Panel title={t("growth.store.title")} description={t("growth.store.hint")}>
      {state.kind === "loading" ? <Skeleton className="h-28 w-full" /> : null}
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("growth.store.failed")}</Banner> : null}
      {state.kind === "ready" ? <Sums c={state.data} /> : null}
    </Panel>
  );
}
