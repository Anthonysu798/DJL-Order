// Finance figures (08 §8, ADM-015): what customers paid and what is left, for today, 7 or 30 days, then the monthly
// statement. Every amount comes from the server; this only lays it out as a sum the owner can follow.
"use client";
import type { FiguresPeriod, PeriodFigures, StatementMonths } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AmountRow, Banner, Button, cn, Panel, ViewPanel, ViewTabs } from "@maple/ui";
import { useCallback, useEffect, useState } from "react";
import { apiCall, apiFile, saveFile } from "../api/index.ts";

const PERIODS: ReadonlyArray<{ value: FiguresPeriod; key: "today" | "last7" | "last30" }> = [{ value: "TODAY", key: "today" }, { value: "7D", key: "last7" }, { value: "30D", key: "last30" }];
type Loaded<T> = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly data: T };

function useRead<T>(path: `/v1/${string}`): { readonly state: Loaded<T>; readonly retry: () => void } {
  const [state, setState] = useState<Loaded<T>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    apiCall<T>("GET", path).then((data) => { if (live) setState({ kind: "ready", data }); }, () => { if (live) setState({ kind: "error" }); });
    return () => { live = false; };
  }, [path, attempt]);
  const retry = useCallback(() => { setState({ kind: "loading" }); setAttempt((a) => a + 1); }, []);
  return { state, retry };
}

export function FinanceFigures({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const [period, setPeriod] = useState<FiguresPeriod>("TODAY");
  const { state, retry } = useRead<PeriodFigures>(`/v1/merchant/stores/${storeId}/figures?period=${period}`);
  // The last period stays on screen, dimmed, until the new one arrives, so the panel never jumps.
  const stale = state.kind === "ready" && state.data.period !== period;
  return (
    <Panel title={t("payments.finance.figures.title")} description={t("payments.finance.figures.hint")}>
      <ViewTabs label={t("shell.period.label")} value={period} onValueChange={(v) => setPeriod(PERIODS.find((p) => p.value === v)?.value ?? "TODAY")}
        tabs={PERIODS.map((p) => ({ value: p.value, label: t(`shell.period.${p.key}`) }))}>
        <ViewPanel value={period} className="min-h-72 pt-2">
          {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.figures.failed")}</Banner> : null}
          {state.kind === "ready" ? <div aria-busy={stale || undefined} className={cn("transition-opacity", stale && "opacity-60")}><Sum figures={state.data} /></div> : null}
        </ViewPanel>
      </ViewTabs>
    </Panel>
  );
}

function Sum({ figures: f }: { readonly figures: PeriodFigures }) {
  const t = useT();
  const locale = useLocale();
  const rows: ReadonlyArray<{ key: "food" | "delivery" | "service" | "tip" | "tax" | "paid" | "refunded" | "fee" | "feeReturned" | "net"; cents: number; optional?: boolean }> = [
    { key: "food", cents: f.food_cents }, { key: "service", cents: f.service_fee_cents, optional: true }, { key: "delivery", cents: f.delivery_fee_cents, optional: true },
    { key: "tip", cents: f.tip_cents, optional: true }, { key: "tax", cents: f.tax_cents },
    { key: "paid", cents: f.captured_cents }, { key: "refunded", cents: -f.refunded_cents, optional: true }, { key: "fee", cents: -f.platform_fee_cents },
    { key: "feeReturned", cents: f.platform_fee_returned_cents, optional: true }, { key: "net", cents: f.net_cents },
  ];
  return (
    <dl className="max-w-lg">
      <AmountRow className="py-2" label={t("payments.finance.figures.orders")} value={f.orders} />
      {rows.filter((r) => !r.optional || r.cents !== 0).map((r) => (
        <AmountRow key={r.key} strong={r.key === "net"} className={cn(r.key !== "net" && "py-2", r.key === "paid" && "mb-4 font-medium text-ink")}
          label={t(`payments.finance.figures.rows.${r.key}`)} value={formatCents(r.cents, locale)} />
      ))}
    </dl>
  );
}

export function Statements({ storeId }: { readonly storeId: string }) {
  const t = useT();
  const locale = useLocale();
  const { state, retry } = useRead<StatementMonths>(`/v1/merchant/stores/${storeId}/statements`);
  const [saving, setSaving] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const save = async (month: string) => {
    setSaving(month);
    setFailed(false);
    try { saveFile(await apiFile(`/v1/merchant/stores/${storeId}/statements/${month}`), `maple-statement-${month}.csv`); } catch { setFailed(true); }
    setSaving(null);
  };
  const name = (month: string) => new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
  return (
    <Panel title={t("payments.finance.statements.title")} description={t("payments.finance.statements.hint")}>
      {state.kind === "error" ? <Banner tone="danger" action={<Button size="sm" onClick={retry}>{t("common.actions.retry")}</Button>}>{t("payments.finance.statements.failed")}</Banner> : null}
      {failed ? <Banner tone="danger">{t("common.states.downloadFailed")}</Banner> : null}
      {state.kind === "ready" && state.data.months.length === 0 ? <p className="text-[15px] text-ink-muted">{t("payments.finance.statements.none")}</p> : null}
      {state.kind === "ready" ? (
        <ul className="-my-1 divide-y divide-line">
          {state.data.months.map((m) => (
            <li key={m} className="flex min-h-12 items-center justify-between gap-4 text-[15px]">
              <span className="text-ink">{name(m)}</span>
              <Button variant="ghost" busy={saving === m} onClick={() => void save(m)} aria-label={t("payments.finance.statements.downloadLabel", { month: name(m) })}>{t("payments.finance.statements.download")}</Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
