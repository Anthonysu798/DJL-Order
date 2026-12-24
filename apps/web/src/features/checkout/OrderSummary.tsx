// The bill: the lines, the all-in breakdown and the bottom line. Every amount is the server's integer cents, only
// formatted here (AGENTS §5 Money, UX-006-2); the total is the biggest number on the page (07 §1).
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { Button, Section } from "@maple/ui";
import type { ReactNode } from "react";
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
    <Section title={t("checkout.summary.title")}
      actions={canEdit ? <Button variant="ghost" shape="key" flush="end" busy={editing} onClick={onEdit}>{t("checkout.summary.editOrder")}</Button> : undefined}>
      <ul className="flex flex-col gap-3">
        {review.quote.lines.map((line, i) => (
          <li key={`${i}-${line.name}`} className="flex items-baseline gap-2 text-[15px]">
            <span className="m-tnum min-w-8 shrink-0 whitespace-nowrap text-ink-subtle">{t("checkout.summary.quantity", { quantity: line.quantity })}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-ink">{line.name}</span>
              {line.options_text ? <span className="mt-0.5 block text-sm break-words text-ink-subtle">{line.options_text}</span> : null}
            </span>
            <span className="m-tnum shrink-0 pl-2 text-right text-ink">{formatCents(line.amount_cents, locale)}</span>
          </li>
        ))}
      </ul>
      <Amounts review={review} />
    </Section>
  );
}

function Amount({ label, value, note }: { readonly label: string; readonly value: string; readonly note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[15px]">
      <dt className="min-w-0 text-ink-muted">
        {label}
        {note ? <span className="mt-0.5 block text-sm text-ink-subtle">{note}</span> : null}
      </dt>
      <dd className="m-tnum shrink-0 text-right text-ink">{value}</dd>
    </div>
  );
}

function Amounts({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const q = review.quote;
  const money = (c: number) => formatCents(c, locale);
  const delivery = q.fulfillment === "DELIVERY";
  const range = q.delivery_fee_range_cents; // PROVISIONAL: shown as a range, total at its top (06 §5.7)
  return (
    <>
      <dl className="mt-5 flex flex-col gap-2.5 border-t border-line pt-5">
        <Amount label={t("common.money.subtotal")} value={money(q.subtotal_cents)} />
        {q.discount_cents > 0 ? <Amount label={t("common.money.discount")} value={formatCents(-q.discount_cents, locale, { signed: true })} /> : null}
        {q.service_fee_cents > 0 ? <Amount label={t("common.money.serviceFee")} value={money(q.service_fee_cents)} note={t("checkout.breakdown.serviceFeeNote")} /> : null}
        {range ? (
          <Amount label={t("common.money.delivery")} value={t("checkout.breakdown.deliveryRange", { low: money(range[0]), high: money(range[1]) })}
            note={t("checkout.breakdown.deliveryRangeNote")} />
        ) : delivery || q.delivery_fee_cents > 0 ? <Amount label={t("common.money.delivery")} value={money(q.delivery_fee_cents)} /> : null}
        {q.tax_breakdown.map((tax) => (
          <Amount key={`${tax.type}-${tax.rate_ppm}`} label={t("checkout.breakdown.taxLabel", { type: tax.type, rate: formatTaxRate(tax.rate_ppm, locale) })} value={money(tax.tax_cents)} />
        ))}
        {delivery || q.tip_cents > 0 ? <Amount label={t("common.money.tip")} value={money(q.tip_cents)} /> : null}
        {q.credit_cents ? <Amount label={t("common.money.credit")} value={formatCents(-q.credit_cents, locale, { signed: true })} /> : null}
        <div className="m-bottom-line mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 text-ink">
          <dt className="text-lg font-bold">{t(range ? "checkout.breakdown.totalUpTo" : "checkout.breakdown.total")}</dt>
          <dd className="m-tnum ml-auto text-right text-[28px] leading-8 font-bold">{money(q.total_cents)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-ink-subtle">{t("checkout.breakdown.allIn")}</p>
    </>
  );
}

/** On a phone the bill is far up the page by the time you pay, so its total is said once more right above the button. */
export function TotalLine({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const q = review.quote;
  return (
    <p className="flex items-baseline justify-between gap-4 text-[17px] font-medium text-ink md:hidden">
      <span>{t(q.delivery_fee_range_cents ? "checkout.breakdown.totalUpTo" : "checkout.breakdown.total")}</span>
      <span className="m-tnum">{formatCents(q.total_cents, locale)}</span>
    </p>
  );
}
