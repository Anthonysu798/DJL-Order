// Review lines and the all-in breakdown. Every amount is the server's integer cents, only formatted here
// (AGENTS §5 Money, UX-006-2); the total is the biggest number on the page (07 §1).
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { AmountRow, Button, Panel } from "@maple/ui";
import { formatTaxRate } from "./checkoutModel.ts";

interface SummaryProps {
  readonly review: CheckoutReview;
  readonly canEdit: boolean;
  readonly editing: boolean;
  readonly onEdit: () => void;
}

export function OrderSummary({ review, canEdit, editing, onEdit }: SummaryProps) {
  const t = useT();
  const locale = useLocale();
  return (
    <Panel title={t("checkout.summary.title")}
      actions={canEdit ? <Button variant="ghost" flush="end" size="md" busy={editing} onClick={onEdit}>{t("checkout.summary.editOrder")}</Button> : undefined}>
      <ul className="flex flex-col gap-3">
        {review.quote.lines.map((line, i) => (
          <li key={`${i}-${line.name}`} className="flex items-baseline gap-2">
            <span className="m-tnum min-w-7 text-[15px] text-ink-subtle">{t("checkout.summary.quantity", { quantity: line.quantity })}</span>
            <span className="min-w-0 flex-1">
              <span className="m-leader font-display text-[17px] font-medium break-words text-ink">{line.name}</span>
              {line.options_text ? <span className="mt-0.5 block text-sm break-words text-ink-subtle">{line.options_text}</span> : null}
            </span>
            <span className="m-tnum shrink-0 text-[15px] text-ink">{formatCents(line.amount_cents, locale)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function PriceBreakdown({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const q = review.quote;
  const money = (c: number) => formatCents(c, locale);
  const delivery = q.fulfillment === "DELIVERY";
  const range = q.delivery_fee_range_cents; // PROVISIONAL: shown as a range, total at its top (06 §5.7)
  return (
    <Panel paper title={t("checkout.breakdown.title")}>
      <dl>
        <AmountRow label={t("common.money.subtotal")} value={money(q.subtotal_cents)} />
        {q.discount_cents > 0 ? <AmountRow label={t("common.money.discount")} value={formatCents(-q.discount_cents, locale, { signed: true })} /> : null}
        {q.service_fee_cents > 0 ? <AmountRow label={t("common.money.serviceFee")} value={money(q.service_fee_cents)} note={t("checkout.breakdown.serviceFeeNote")} /> : null}
        {range ? (
          <AmountRow label={t("common.money.delivery")} value={t("checkout.breakdown.deliveryRange", { low: money(range[0]), high: money(range[1]) })}
            note={t("checkout.breakdown.deliveryRangeNote")} />
        ) : delivery || q.delivery_fee_cents > 0 ? <AmountRow label={t("common.money.delivery")} value={money(q.delivery_fee_cents)} /> : null}
        {q.tax_breakdown.map((tax) => (
          <AmountRow key={`${tax.type}-${tax.rate_ppm}`} label={t("checkout.breakdown.taxLabel", { type: tax.type, rate: formatTaxRate(tax.rate_ppm, locale) })} value={money(tax.tax_cents)} />
        ))}
        {delivery || q.tip_cents > 0 ? <AmountRow label={t("common.money.tip")} value={money(q.tip_cents)} /> : null}
        <AmountRow strong label={t(range ? "checkout.breakdown.totalUpTo" : "checkout.breakdown.total")} value={money(q.total_cents)} />
      </dl>
      <p className="mt-2 text-sm text-ink-subtle">{t("checkout.breakdown.allIn")}</p>
    </Panel>
  );
}
