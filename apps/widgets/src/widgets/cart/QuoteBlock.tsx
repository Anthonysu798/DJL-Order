// Totals exactly as quote_order returned them. Nothing here adds or multiplies: each row is one server amount
// (AGENTS §5, 06 §8 "never show a total that did not come from quote_order").
import { formatCents, useLocale, useT } from "@maple/i18n/agent";
import type { ReactNode } from "react";
import { Notice } from "../../controls/index.ts";
import type { Quote } from "../../payloads/index.ts";

function Row({ label, value, total = false }: { readonly label: ReactNode; readonly value: string; readonly total?: boolean }) {
  return (
    <>
      <dt className={total ? "w-total" : undefined}>{label}</dt>
      <dd className={total ? "w-total" : undefined}>{value}</dd>
    </>
  );
}

export function QuoteBlock({ quote, stale }: { readonly quote: Quote; readonly stale: boolean }) {
  const t = useT();
  const locale = useLocale();
  const money = (cents: number) => formatCents(cents, locale);
  return (
    <div className="w-stack">
      {stale && <Notice tone="warning">{t("agent.widget.stale")}</Notice>}
      <dl className="w-totals" aria-label={t("agent.quote.total")}>
        <Row label={t("agent.widget.subtotal")} value={money(quote.subtotal_cents)} />
        {/* discount_cents is a positive amount taken off; shown signed, not subtracted from anything here. */}
        {quote.discount_cents !== 0 && <Row label={t("agent.quote.discount")} value={formatCents(-quote.discount_cents, locale, { signed: true })} />}
        {quote.service_fee_payer === "CUSTOMER" && quote.service_fee_cents !== 0 && <Row label={t("agent.quote.service")} value={money(quote.service_fee_cents)} />}
        {quote.delivery_fee_cents !== 0 && <Row label={t("agent.quote.delivery")} value={money(quote.delivery_fee_cents)} />}
        <Row label={quote.tax_label} value={money(quote.tax_cents)} />
        {quote.tip_cents !== 0 && <Row label={t("agent.quote.tip")} value={money(quote.tip_cents)} />}
        <Row label={t("agent.quote.total")} value={money(quote.total_cents)} total />
      </dl>
      <p className="w-meta">{t("agent.quote.pricePromise")}</p>
    </div>
  );
}
