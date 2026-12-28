// What DJL Order earned, day by day, and the open differences between Stripe and our books (09 §7, ADM-014). The figures come finished
// from the api; closing a difference records why and moves no money.
"use client";
import type { AdminFinance, FinanceDays, FinanceItem, FinanceResolution } from "@maple/contracts";
import { formatCents, formatCount, formatDay, useLocale, useT } from "@maple/i18n";
import { Button, PageBody, Panel } from "@maple/ui";
import Link from "next/link";
import { useRef, useState } from "react";
import { ConfirmSheet, useAdminAction, type OwnWords } from "../admin-actions/index.ts";
import { ADMIN_TIME_ZONE, AdminHeader, ConsoleEmpty, FigureStrip } from "../admin-shell/index.ts";
import { apiCall } from "../api/index.ts";

const PERIODS: readonly FinanceDays[] = ["7", "30", "90"];
const CODES: readonly FinanceResolution["code"][] = ["TIMING", "PROVIDER_ERROR_CLAIMED", "WRITE_OFF", "MERCHANT_CREDIT"];
const REFUSED: OwnWords = { CLOSED: "books.closed", CHANGED: "books.changed", NOT_FOUND: "books.closed" };
/** A date without a time: noon, so no time zone turns it into the day before. */
const dayAt = (day: string) => `${day}T17:00:00.000Z`;

function DayTable({ data }: { readonly data: AdminFinance }) {
  const t = useT();
  const locale = useLocale();
  const money = (c: number) => formatCents(c, locale);
  const cell = "py-2.5 pl-4 text-right whitespace-nowrap";
  return (
    <div className="overflow-x-auto" role="region" aria-label={t("books.days")} tabIndex={0}>
      <table className="m-tnum w-full min-w-[640px] border-collapse text-[15px] text-ink">
        <thead><tr className="border-b border-line text-sm text-ink-subtle">
          <th scope="col" className="py-2 text-left font-normal">{t("books.day")}</th>
          {(["orders", "sales", "fee", "returned", "couriers", "credits", "left"] as const).map((k) => <th key={k} scope="col" className="py-2 pl-4 text-right font-normal">{t(`books.col.${k}`)}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">{data.days.map((d) => (
          <tr key={d.day}>
            <th scope="row" className="py-2.5 text-left font-normal whitespace-nowrap">{formatDay(dayAt(d.day), locale, ADMIN_TIME_ZONE)}</th>
            <td className={cell}>{formatCount(d.orders, locale)}</td><td className={cell}>{money(d.sales_cents)}</td><td className={cell}>{money(d.fee_cents)}</td><td className={cell}>{money(d.fee_returned_cents)}</td>
            <td className={cell}>{money(d.couriers_cents)}</td><td className={cell}>{money(d.credits_cents)}</td><td className={`${cell} font-medium ${d.left_cents < 0 ? "text-danger" : ""}`}>{money(d.left_cents)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Difference({ i, onClose }: { readonly i: FinanceItem; readonly onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const amount = (c: number | null) => (c === null ? t("books.nothing") : formatCents(c, locale));
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4">
      <span className="min-w-0 flex-1 basis-64">
        <span className="block text-[15px] font-medium text-ink">{t(`books.kind.${i.kind}`)}</span>
        <span className="m-tnum block text-sm text-ink-muted">{t("books.compare", { ours: amount(i.expected_cents), theirs: amount(i.actual_cents) })}</span>
        <span className="m-tnum block text-sm break-all text-ink-subtle">{formatDay(dayAt(i.day), locale, ADMIN_TIME_ZONE)}{i.external_ref ? ` · ${i.external_ref}` : ""}</span>
      </span>
      {i.order_id && i.order_code ? <Link href={`/admin/orders/${i.order_id}`} className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">{i.order_code}</Link> : null}
      <Button onClick={onClose}>{t("books.close")}</Button>
    </li>
  );
}

export function FinanceView({ initial }: { readonly initial: AdminFinance }) {
  const t = useT();
  const locale = useLocale();
  const [data, setData] = useState(initial);
  const [period, setPeriod] = useState<FinanceDays>("30");
  const [asking, setAsking] = useState<FinanceItem | null>(null);
  const [code, setCode] = useState<FinanceResolution["code"]>("TIMING");
  const [failed, setFailed] = useState(false);
  const asked = useRef(0);
  const read = async (days: FinanceDays) => {
    setPeriod(days);
    const mine = ++asked.current; // a slow answer to an earlier press must not show under this period
    try {
      const answer = await apiCall<AdminFinance>("GET", `/v1/admin/finance?days=${days}`);
      if (mine === asked.current) { setData(answer); setFailed(false); }
    } catch {
      if (mine === asked.current) setFailed(true);
    }
  };
  const action = useAdminAction(() => { void read(period); }, REFUSED);
  const { total } = data;
  const perOrder = total.orders === 0 ? null : Math.round(total.left_cents / total.orders);
  return (
    <>
      <AdminHeader title={t("books.title")} subtitle={t("books.lead")} />
      <PageBody>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("books.period")}>
          {PERIODS.map((p) => <Button key={p} variant={p === period ? "primary" : "secondary"} aria-pressed={p === period} onClick={() => void read(p)}>{t("books.lastDays", { count: Number.parseInt(p, 10) })}</Button>)}
        </div>
        {failed ? <p role="alert" className="m-fault">{t("books.failed")}</p> : null}
        <FigureStrip figures={[
          { label: t("books.col.orders"), value: formatCount(total.orders, locale) },
          { label: t("books.col.sales"), value: formatCents(total.sales_cents, locale), note: t("books.salesNote") },
          { label: t("books.col.left"), value: formatCents(total.left_cents, locale), note: t("books.leftNote"), bad: total.left_cents < 0 },
          { label: t("books.perOrder"), value: perOrder === null ? "—" : formatCents(perOrder, locale) },
        ]} />
        <Panel title={t("books.open", { count: data.open_count })} description={t("books.openLead")}>
          {data.open.length === 0 ? <ConsoleEmpty art="ticket" title={t("books.none")} body={t("books.noneBody")} />
            : <ul className="-mt-2 divide-y divide-line">{data.open.map((i) => <Difference key={i.id} i={i} onClose={() => { setCode("TIMING"); setAsking(i); }} />)}</ul>}
        </Panel>
        <Panel title={t("books.days")} description={t("books.daysLead")}>
          {data.days.length === 0 ? <p className="text-[15px] text-ink-muted">{t("books.noOrders")}</p> : <DayTable data={data} />}
        </Panel>
      </PageBody>
      {asking ? (
        <ConfirmSheet title={t("books.close")} effect={t("books.closeEffect")} confirm={t("books.close")} ask="reason" max={500} done={t("books.saved")} action={action} onClose={() => setAsking(null)}
          onConfirm={async (reason) => { await apiCall("POST", `/v1/admin/finance/items/${asking.id}/resolution`, { code, reason, expected_cents: asking.expected_cents, actual_cents: asking.actual_cents }); await read(period); }}>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="books-code" className="text-sm font-medium text-ink">{t("books.why")}</label>
            <select id="books-code" className="min-h-12 rounded-sm border border-field bg-surface px-3 text-[15px] text-ink" value={code} onChange={(e) => setCode(CODES.find((c) => c === e.target.value) ?? "TIMING")}>
              {CODES.map((c) => <option key={c} value={c}>{t(`books.code.${c}`)}</option>)}
            </select>
          </div>
        </ConfirmSheet>
      ) : null}
    </>
  );
}
