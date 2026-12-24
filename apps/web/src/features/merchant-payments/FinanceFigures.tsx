// Finance figures (08 §8, ADM-015): what customers paid and what is left, for today, 7 or 30 days, then the monthly
// statement. Every amount comes from the server; this only lays it out as a sum the owner can follow.
"use client";
import type { FiguresPeriod, PeriodFigures, StatementMonths } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AmountRow, Banner, Button, cn, Panel, RollingNumber, toast, ViewPanel, ViewTabs } from "@maple/ui";
import { useState } from "react";
import { apiFile, saveFile } from "../api/index.ts";
import { useRead } from "./useRead.ts";

const PERIODS: ReadonlyArray<{ value: FiguresPeriod; key: "today" | "last7" | "last30" }> = [{ value: "TODAY", key: "today" }, { value: "7D", key: "last7" }, { value: "30D", key: "last30" }];

export function FinanceFigures({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const [period, setPeriod] = useState<FiguresPeriod>("TODAY");
  const { state, retry } = useRead<PeriodFigures>(`/v1/merchant/stores/${storeId}/figures?period=${period}`);
  // The last period stays on screen, dimmed, until the new one arrives, so the panels never jump.
  const stale = state.kind === "ready" && state.data.period !== period;
  return (
    <section aria-labelledby="earned" className="min-w-0">
      <div className="mb-4">
        <h2 id="earned" className="font-display text-[22px] font-medium text-ink">{t("payments.finance.figures.title")}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t("payments.finance.figures.hint")}</p>
      </div>
      <ViewTabs label={t("shell.period.label")} value={period} onValueChange={(v) => setPeriod(PERIODS.find((p) => p.value === v)?.value ?? "TODAY")}
        tabs={PERIODS.map((p) => ({ value: p.value, label: t(`shell.period.${p.key}`) }))}>
        <ViewPanel value={period} className="min-h-72 pt-4">
          {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.figures.failed")}</Banner> : null}
          {state.kind === "ready" ? (
            <div aria-busy={stale || undefined} className={cn("grid gap-4 transition-opacity duration-300 xl:grid-cols-2", stale && "opacity-60")}>
              <Kept figures={state.data} />
              <Panel><Sum figures={state.data} /></Panel>
            </div>
          ) : null}
        </ViewPanel>
      </ViewTabs>
    </section>
  );
}

/** What is left for the restaurant, and where the rest of the customers' money went, each drawn against all they paid. */
function Kept({ figures: f }: { readonly figures: PeriodFigures }) {
  const t = useT();
  const locale = useLocale();
  const all = Math.max(1, f.captured_cents);
  const bars = [{ key: "paid", cents: f.captured_cents }, { key: "refunded", cents: f.refunded_cents }, { key: "fee", cents: f.platform_fee_cents }] as const;
  return (
    <Panel tone="ember" className="flex flex-col" bodyClassName="flex flex-1 flex-col justify-between gap-10">
      <div>
        <p className="text-[15px] font-medium text-ink">{t("payments.finance.figures.rows.net")}</p>
        <p className="m-figure mt-4 text-[64px] text-ink sm:text-[84px]"><RollingNumber value={formatCents(f.net_cents, locale)} /></p>
      </div>
      <div aria-hidden className="flex flex-col gap-3">
        {bars.map((b, i) => (
          <div key={b.key} className="flex flex-col gap-1.5 text-sm text-ink">
            <span className="flex justify-between gap-3"><span>{t(`payments.finance.figures.rows.${b.key}`)}</span><span className="m-tnum font-medium">{formatCents(b.cents, locale)}</span></span>
            <span className="m-hatch block h-3.5 rounded-full"><span className="m-grow-x block h-full min-w-1 rounded-full bg-ink" style={{ width: `${Math.min(100, (b.cents / all) * 100)}%`, opacity: 1 - i * 0.22, animationDelay: `${i * 80}ms` }} /></span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Sum({ figures: f }: { readonly figures: PeriodFigures }) {
  const t = useT();
  const locale = useLocale();
  const rows: ReadonlyArray<{ key: "food" | "delivery" | "service" | "tip" | "tax" | "paid" | "refunded" | "fee" | "feeReturned" | "credit"; cents: number; optional?: boolean }> = [
    { key: "food", cents: f.food_cents }, { key: "service", cents: f.service_fee_cents, optional: true }, { key: "delivery", cents: f.delivery_fee_cents, optional: true },
    { key: "tip", cents: f.tip_cents, optional: true }, { key: "tax", cents: f.tax_cents }, { key: "credit", cents: -(f.credit_cents ?? 0), optional: true },
    { key: "paid", cents: f.captured_cents }, { key: "refunded", cents: -f.refunded_cents, optional: true }, { key: "fee", cents: -f.platform_fee_cents },
    { key: "feeReturned", cents: f.platform_fee_returned_cents, optional: true },
  ];
  return (
    <dl>
      <AmountRow className="py-2" label={t("payments.finance.figures.orders")} value={f.orders} />
      {rows.filter((r) => !r.optional || r.cents !== 0).map((r) => (
        <AmountRow key={r.key} className={cn("py-2", r.key === "paid" && "mb-4 text-lg font-medium text-ink")}
          label={t(`payments.finance.figures.rows.${r.key}`)} value={formatCents(r.cents, locale)} />
      ))}
    </dl>
  );
}

/** Deliveries the courier company bills to the restaurant, outside Stripe and outside our fee (M11 §4.6). */
function OwnCouriers({ of }: { readonly of: StatementMonths["couriers"][number] | undefined }) {
  const t = useT();
  const locale = useLocale();
  if (!of) return null;
  return (
    <span className="block text-sm text-ink-muted">
      {t("couriers.bill.month", { count: of.deliveries })}{of.extra_cents > 0 ? ` ${t("couriers.bill.monthExtra", { amount: formatCents(of.extra_cents, locale) })}` : null}
    </span>
  );
}

export function Statements({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const locale = useLocale();
  const { state, retry } = useRead<StatementMonths>(`/v1/merchant/stores/${storeId}/statements`);
  const [saving, setSaving] = useState<string | null>(null);
  const save = async (month: string) => {
    setSaving(month);
    try { saveFile(await apiFile(`/v1/merchant/stores/${storeId}/statements/${month}`), `maple-statement-${month}.csv`); } catch { toast({ tone: "danger", title: t("common.states.downloadFailed") }); }
    setSaving(null);
  };
  const name = (month: string) => new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
  return (
    <Panel title={t("payments.finance.statements.title")} description={t("payments.finance.statements.hint")}>
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.statements.failed")}</Banner> : null}
      {state.kind === "ready" && state.data.months.length === 0 ? <p className="text-[15px] text-ink-muted">{t("payments.finance.statements.none")}</p> : null}
      {state.kind === "ready" ? (
        <ul className="-my-1 divide-y divide-line">
          {state.data.months.map((m) => (
            <li key={m} className="flex min-h-12 items-center justify-between gap-4 text-[15px]">
              <span className="min-w-0 py-2 text-ink">{name(m)}<OwnCouriers of={state.data.couriers.find((c) => c.month === m)} /></span>
              <Button variant="ghost" busy={saving === m} onClick={() => void save(m)} aria-label={t("payments.finance.statements.downloadLabel", { month: name(m) })}>{t("payments.finance.statements.download")}</Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
