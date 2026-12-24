// The quote, line by line. Every amount is the server's; nothing here is added up (AGENTS §5 Money).
"use client";
import type { CartView, QuoteView } from "@maple/contracts";
import { formatCents, formatPercent, useLocale, useT } from "@maple/i18n";
import { AmountRow, Section } from "@maple/ui";
import type { ReactNode } from "react";

function QuoteRows({ quote }: { readonly quote: QuoteView }) {
  const t = useT();
  const locale = useLocale();
  const money = (c: number) => formatCents(c, locale);
  const range = quote.delivery_fee_range_cents;
  return (
    <>
      {quote.discount_cents > 0 ? <AmountRow label={t("common.money.discount")} value={formatCents(-quote.discount_cents, locale, { signed: true })} /> : null}
      {quote.service_fee_cents > 0 ? <AmountRow label={t("common.money.serviceFee")} note={t("checkout.breakdown.serviceFeeNote")} value={money(quote.service_fee_cents)} /> : null}
      {range ? <AmountRow label={t("common.money.delivery")} note={t("shop.cart.deliveryNote")} value={t("checkout.breakdown.deliveryRange", { low: money(range[0]), high: money(range[1]) })} />
        : quote.fulfillment === "DELIVERY" ? <AmountRow label={t("common.money.delivery")} value={money(quote.delivery_fee_cents)} /> : null}
      {quote.tax_breakdown.map((x) => (
        <AmountRow key={`${x.type}-${x.rate_ppm}`} label={t("checkout.breakdown.taxLabel", { type: x.type, rate: formatPercent(x.rate_ppm / 1_000_000, locale, x.rate_ppm % 10_000 === 0 ? 0 : 3) })} value={money(x.tax_cents)} />
      ))}
      {quote.credit_cents ? <AmountRow label={t("common.money.credit")} value={formatCents(-quote.credit_cents, locale, { signed: true })} /> : null}
      <AmountRow strong className="m-bottom-line mt-3" label={t(range ? "shop.cart.totalUpTo" : "shop.cart.total")} value={money(quote.total_cents)} />
    </>
  );
}

export function PriceSummary({ cart, quote, pricing, children }: { readonly cart: CartView; readonly quote: QuoteView | null; readonly pricing: boolean; readonly children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Section title={t("shop.cart.price")}>
      <dl><AmountRow label={t("common.money.subtotal")} value={formatCents(quote?.subtotal_cents ?? cart.subtotal_cents, locale)} />{quote ? <QuoteRows quote={quote} /> : null}</dl>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-subtle">{quote ? "" : t(pricing ? "shop.cart.pricing" : "shop.cart.priceWait")}</p>
      {children}
    </Section>
  );
}
