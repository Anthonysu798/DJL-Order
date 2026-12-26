// The top of /admin/growth: how invitations used in the last 7, 30 or 90 days moved from the link to the credit (09 §6.2).
// One chart, in ink: a bar per step against the first one. Counts, shares and amounts are the server's; the page only
// draws them. Nobody is named here.
"use client";
import type { ReferralFunnel } from "@maple/contracts";
import { formatCents, formatCount, formatList, formatPercent, useLocale, useT } from "@maple/i18n";
import { Button, cx, Panel, Skeleton } from "@maple/ui";
import { ConsoleEmpty } from "../admin-shell/index.ts";
import { FunnelTables } from "./FunnelTables.tsx";
import { funnelRows, nobodyJoined, PERIODS, type FunnelRow, type Period } from "./funnelRows.ts";
import { useReferralFunnel } from "./useReferralFunnel.ts";

const WAITING = { ORDER_COUNTED: "referralFunnel.waiting.ORDER_COUNTED", EARNED: "referralFunnel.waiting.EARNED", PAID: "referralFunnel.waiting.PAID" } as const;

function Periods({ days, onChoose }: { readonly days: Period; readonly onChoose: (d: Period) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t("referralFunnel.period.label")} className="flex gap-1">
      {PERIODS.map((d) => (
        <button key={d} type="button" aria-pressed={d === days} onClick={() => onChoose(d)}
          className={cx("m-tnum min-h-9 rounded-full px-3 text-sm whitespace-nowrap transition-colors duration-100 pointer-coarse:min-h-11", d === days ? "bg-ink text-bg" : "text-ink-muted hover:bg-sunken hover:text-ink")}>
          {t("referralFunnel.period.days", { days: d })}
        </button>
      ))}
    </div>
  );
}

function Step({ row }: { readonly row: FunnelRow }) {
  const t = useT();
  const locale = useLocale();
  const n = (count: number) => formatCount(count, locale);
  const notes = row.step === "JOINED" ? [] : [row.waiting > 0 ? t(WAITING[row.step], { count: row.waiting }) : "", row.ended > 0 ? t("referralFunnel.ended", { count: row.ended }) : ""];
  const under = formatList(notes, locale);
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-[15px] text-ink">{t(`referralFunnel.step.${row.step}`)}</span>
        <span className="m-tnum ml-auto flex items-baseline gap-3">
          {row.rate === null ? null : <span className="text-sm text-ink-subtle">{t("referralFunnel.rate", { rate: formatPercent(row.rate, locale) })}</span>}
          <span className="font-display text-[28px] leading-9 font-medium text-ink">{n(row.count)}</span>
        </span>
      </div>
      <span aria-hidden className="mt-1 block h-3 overflow-hidden rounded-full bg-fill">{row.count > 0 ? <span className="block h-full min-w-1 rounded-full bg-ink" style={{ width: `${row.width}%` }} /> : null}</span>
      {under ? <p className="mt-2 text-sm text-ink-subtle">{under}</p> : null}
    </li>
  );
}

/** Four amounts in one quiet row: they explain the chart and must not look like a second one. */
function Money({ money }: { readonly money: ReferralFunnel["money"] }) {
  const t = useT();
  const locale = useLocale();
  const amounts = [["earned", money.earned_cents], ["waiting", money.waiting_cents], ["paid", money.paid_cents], ["takenBack", money.taken_back_cents]] as const;
  return (
    <section aria-labelledby="funnel-money" className="mt-6 border-t border-line pt-5">
      <h3 id="funnel-money" className="text-[15px] font-medium text-ink">{t("referralFunnel.money.title")}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {amounts.map(([key, cents]) => (
          <div key={key} className="min-w-0"><dt className="text-sm text-ink-subtle">{t(`referralFunnel.money.${key}`)}</dt><dd className="m-tnum mt-1 text-[19px] leading-6 font-medium text-ink">{formatCents(cents, locale)}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function Loaded({ funnel }: { readonly funnel: ReferralFunnel }) {
  const t = useT();
  return (
    <>
      <ol className="flex flex-col gap-5">{funnelRows(funnel).map((row) => <Step key={row.step} row={row} />)}</ol>
      {funnel.waiting_for_budget > 0 || funnel.undone > 0 ? (
        <div className="mt-4 flex flex-col gap-1 text-sm text-ink-subtle">
          {funnel.waiting_for_budget > 0 ? <p>{t("referralFunnel.budget", { count: funnel.waiting_for_budget })}</p> : null}
          {funnel.undone > 0 ? <p>{t("referralFunnel.undone", { count: funnel.undone })}</p> : null}
        </div>
      ) : null}
      <Money money={funnel.money} />
      <FunnelTables funnel={funnel} />
    </>
  );
}

const Loading = () => <div className="flex flex-col gap-6">{[100, 62, 38, 24].map((w) => <div key={w} className="flex flex-col gap-2"><Skeleton className="h-5 w-40" /><div style={{ width: `${w}%` }}><Skeleton className="h-3 rounded-full" /></div></div>)}</div>;

/** `changes`: how many decisions were made on the page since it loaded; each one is a reason to read the numbers again. */
export function ReferralFunnelPanel({ initial, changes }: { readonly initial: ReferralFunnel | null; readonly changes: number }) {
  const t = useT();
  const { state, choose, retry } = useReferralFunnel(initial, changes);
  const loading = state.status === "loading";
  return (
    <Panel title={t("referralFunnel.title")} description={t("referralFunnel.hint", { days: state.days })} actions={<Periods days={state.days} onChoose={choose} />}>
      <div aria-busy={loading}>
        {state.data ? (nobodyJoined(state.data) ? <ConsoleEmpty art="ticket" title={t("referralFunnel.empty.title")} body={state.days === 90 ? undefined : t("referralFunnel.empty.body")} /> : <Loaded funnel={state.data} />)
          : loading ? <><p role="status" className="sr-only">{t("common.states.loading")}</p><Loading /></>
            : <div role="alert" className="flex flex-wrap items-center justify-between gap-3 py-2"><p className="text-[15px] text-ink">{t("referralFunnel.problem")}</p><Button variant="secondary" onClick={retry}>{t("common.actions.retry")}</Button></div>}
      </div>
    </Panel>
  );
}
