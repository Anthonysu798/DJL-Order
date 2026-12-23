// /o/[id]/receipt (07 UX-007/008): what was charged and by whom, on one sheet that prints or saves as a PDF. Opens with the
// same proof as the order page. Every amount is the server's; the restaurant is the seller (04 §3.1).
"use client";
import type { OrderReceipt } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { AmountRow, Banner, Button, buttonVariants, Icon, PrinterIcon } from "@maple/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure } from "../api/index.ts";
import { formatTaxRate } from "../checkout/index.ts";
import { cardName } from "./paymentLine.ts";
import { trackingApi } from "./trackingApi.ts";
import { LinkInvalid, LoadError, TrackingHeader, TrackingSkeleton } from "./TrackingStates.tsx";
import { browserTokenEnv, takeTrackingToken } from "./trackingToken.ts";

type State = { readonly kind: "loading" | "invalid" | "error" } | { readonly kind: "ready"; readonly receipt: OrderReceipt };

function useReceipt(orderId: string): { readonly state: State; readonly reload: () => void } {
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const token = takeTrackingToken(browserTokenEnv(), orderId);
    const gone = (e: unknown) => e instanceof ApiFailure && e.status === 404;
    try {
      // An old link: the person may still be signed in.
      const receipt = await trackingApi.receipt(orderId, token).catch((e: unknown) => { if (token && gone(e)) return trackingApi.receipt(orderId, null); throw e; });
      setState({ kind: "ready", receipt });
    } catch (e) {
      setState({ kind: gone(e) ? "invalid" : "error" });
    }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  return { state, reload: () => void load() };
}

function Amounts({ r }: { readonly r: OrderReceipt }) {
  const t = useT();
  const locale = useLocale();
  const money = (c: number) => formatCents(c, locale);
  const paid = r.charged === "AUTHORIZED_HOLD" ? "held" : r.charged === "NOT_CHARGED" ? "notCharged" : "charged";
  return (
    <div>
      <dl>
      <AmountRow label={t("common.money.subtotal")} value={money(r.subtotal_cents)} />
      {r.discount_cents > 0 ? <AmountRow label={t("common.money.discount")} value={formatCents(-r.discount_cents, locale, { signed: true })} /> : null}
      {r.service_fee_cents > 0 ? <AmountRow label={t("common.money.serviceFee")} value={money(r.service_fee_cents)} /> : null}
      {r.fulfillment === "DELIVERY" ? <AmountRow label={t("common.money.delivery")} value={money(r.delivery_fee_cents)} /> : null}
      {r.taxes.map((x) => <AmountRow key={`${x.type}-${x.rate_ppm}`} label={t("track.receipt.taxes", { type: x.type, rate: formatTaxRate(x.rate_ppm, locale) })} value={money(x.tax_cents)} />)}
      {r.tip_cents > 0 ? <AmountRow label={t("common.money.tip")} value={money(r.tip_cents)} /> : null}
      <AmountRow strong label={t("common.money.total")} value={money(r.total_cents)} />
      </dl>
      <p className="mt-3 text-sm text-ink-muted">{paid === "charged" && r.card ? t("track.receipt.chargedTo", { card: cardName(t, r.card) }) : t(`track.receipt.${paid}`)}</p>
      {r.refunds.length > 0 ? <dl>{r.refunds.map((x) => <AmountRow key={x.at} label={t("track.receipt.refund", { date: formatScheduled(x.at, locale, r.store_timezone) })} value={formatCents(-x.amount_cents, locale, { signed: true })} />)}</dl> : null}
    </div>
  );
}

function Sheet({ r }: { readonly r: OrderReceipt }) {
  const t = useT();
  const locale = useLocale();
  const s = r.seller;
  return (
    <article className="flex flex-col m-paper m-torn gap-6 px-5 pt-6 sm:px-8 sm:pt-8 print:p-0">
      <header>
        <h1 className="font-display text-[32px] leading-tight font-medium tracking-[-0.02em] break-words text-ink">{s.store_name}</h1>
        <p className="m-tnum mt-1 text-[15px] text-ink-muted">{t("track.orderCode", { code: r.short_code })} · <time dateTime={r.placed_at}>{formatScheduled(r.placed_at, locale, r.store_timezone)}</time></p>
      </header>
      <ul className="flex flex-col gap-3">
        {r.lines.map((l, i) => (
          <li key={`${i}-${l.name}`} className="flex items-baseline gap-2 text-[15px]">
            <span className="m-tnum min-w-7 text-ink-subtle">{t("checkout.summary.quantity", { quantity: l.quantity })}</span>
            <span className="min-w-0 flex-1 break-words text-ink">
              <span className="m-leader font-medium">{l.name}</span>
              {l.options.length > 0 ? <span className="block text-sm text-ink-subtle">{l.options.join(", ")}</span> : null}
              {l.removed > 0 ? <span className="block text-sm text-ink-muted">{t("track.receipt.removed", { quantity: l.removed })}</span> : null}
            </span>
            <span className="m-tnum shrink-0 text-ink">{formatCents(l.line_cents, locale)}</span>
          </li>
        ))}
      </ul>
      <Amounts r={r} />
      <footer className="text-sm break-words text-ink-muted">
        <p>{t("track.receipt.soldBy", { name: s.legal_name })}</p>
        <p>{s.address}</p>
        {s.gst_hst_number ? <p className="m-tnum">{t("track.receipt.gst", { number: s.gst_hst_number })}</p> : null}
        {s.qst_number ? <p className="m-tnum">{t("track.receipt.qst", { number: s.qst_number })}</p> : null}
        <p className="mt-2">{t("track.receipt.collects")}</p>
      </footer>
    </article>
  );
}

export function ReceiptPage({ orderId }: { readonly orderId: string }) {
  const t = useT();
  const { state, reload } = useReceipt(orderId);
  return (
    <div className="min-h-dvh bg-bg print:bg-white">
      <div className="print:hidden"><TrackingHeader /></div>
      <main id="main" className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 pt-6 pb-16 sm:px-6 print:max-w-none print:p-0">
        {state.kind === "loading" ? <TrackingSkeleton /> : state.kind === "invalid" ? <LinkInvalid /> : state.kind === "error" ? <LoadError onRetry={reload} /> : null}
        {state.kind === "ready" ? (
          <>
            {state.receipt.test_order ? <Banner tone="info">{t("track.testOrder")}</Banner> : null}
            <Sheet r={state.receipt} />
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button variant="primary" onClick={() => window.print()}><Icon icon={PrinterIcon} />{t("track.receipt.print")}</Button>
              <Link href={`/o/${orderId}`} className={buttonVariants({ variant: "ghost" })}>{t("track.receipt.back")}</Link>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
