// The bill, line by line, with the guest-check double rule under the total. Every amount is the server's; nothing here
// is added up (AGENTS §5 Money). Until the quote is in, only the cart's own subtotal shows.
"use client";
import type { CartView, QuoteView } from "@maple/contracts";
import { formatCents, formatPercent, useLocale, useT } from "@maple/i18n";

function Row({ label, value, note, strong }: { readonly label: string; readonly value: string; readonly note?: string; readonly strong?: boolean }) {
  return <div className={strong ? "bill-r b" : "bill-r"}><span>{label}{note ? <small>{note}</small> : null}</span><span>{value}</span></div>;
}

function QuoteRows({ quote }: { readonly quote: QuoteView }) {
  const t = useT();
  const locale = useLocale();
  const money = (c: number) => formatCents(c, locale);
  const range = quote.delivery_fee_range_cents;
  return (
    <>
      {quote.discount_cents > 0 ? <Row label={t("common.money.discount")} value={formatCents(-quote.discount_cents, locale, { signed: true })} /> : null}
      {quote.service_fee_cents > 0 ? <Row label={t("common.money.serviceFee")} note={t("checkout.breakdown.serviceFeeNote")} value={money(quote.service_fee_cents)} /> : null}
      {range ? <Row label={t("common.money.delivery")} note={t("shop.cart.deliveryNote")} value={t("checkout.breakdown.deliveryRange", { low: money(range[0]), high: money(range[1]) })} />
        : quote.fulfillment === "DELIVERY" ? <Row label={t("common.money.delivery")} value={money(quote.delivery_fee_cents)} /> : null}
      {quote.tax_breakdown.map((x) => (
        <Row key={`${x.type}-${x.rate_ppm}`} label={t("checkout.breakdown.taxLabel", { type: x.type, rate: formatPercent(x.rate_ppm / 1_000_000, locale, x.rate_ppm % 10_000 === 0 ? 0 : 3) })} value={money(x.tax_cents)} />
      ))}
      {quote.credit_cents ? <Row label={t("common.money.credit")} value={formatCents(-quote.credit_cents, locale, { signed: true })} /> : null}
      <div className="bill-t"><span>{t(range ? "shop.cart.totalUpTo" : "shop.cart.total")}</span><span>{money(quote.total_cents)}</span></div>
    </>
  );
}

/** `pricing`: a quote is on its way; otherwise something has to change before there can be one. */
export function BagBill({ cart, quote, pricing }: { readonly cart: CartView; readonly quote: QuoteView | null; readonly pricing: boolean }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="bag-bill">
      <Row strong={!quote} label={t("common.money.subtotal")} value={formatCents(quote?.subtotal_cents ?? cart.subtotal_cents, locale)} />
      {quote ? <QuoteRows quote={quote} /> : null}
      <p role="status" className="m bag-wait">{quote ? "" : t(pricing ? "shop.cart.pricing" : "shop.cart.priceWait")}</p>
    </div>
  );
}
