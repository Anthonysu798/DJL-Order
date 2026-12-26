// The order and its bill, as the receipt on the approved board: the lines, the all-in breakdown and the total over a
// double rule. Every amount is the server's integer cents, only formatted here (AGENTS §5 Money, UX-006-2); the total
// is the biggest number on the page (07 §1). The lines have no photos and the restaurant no logo: a checkout carries neither.
"use client";
import type { CheckoutReview } from "@maple/contracts";
import { formatCents, useLocale, useT } from "@maple/i18n";
import { ArrowDown01Icon, Icon } from "@maple/ui";
import { useId, useState, type ReactNode } from "react";
import { Amount } from "./CheckoutControls.tsx";
import { formatTaxRate } from "./checkoutModel.ts";

/** What "Change the order" needs: it opens the cart again, so it is there only while nothing is being paid. */
interface EditOrderProps {
  readonly canEdit: boolean;
  readonly editing: boolean;
  readonly onEdit: () => void;
}

/** First letter of the restaurant's name, for the round plate where a logo would be. The name is untrusted text. */
function StoreMark({ name }: { readonly name: string }) {
  const first = [...name.trim()][0] ?? "";
  return <span className="co-logo" aria-hidden="true">{first.toLocaleUpperCase()}</span>;
}

/** "Pickup · 2 items" */
function useOrderSub(review: CheckoutReview): string {
  const t = useT();
  const count = review.quote.lines.reduce((n, line) => n + line.quantity, 0);
  return t("pay.order.sub", { mode: t(review.quote.fulfillment === "PICKUP" ? "checkout.store.pickup" : "checkout.store.delivery"), items: t("pay.order.items", { count }) });
}

function OrderLines({ review, canEdit, editing, onEdit }: EditOrderProps & { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <ul>
        {review.quote.lines.map((line, i) => (
          <li key={`${i}-${line.name}`} className="ln">
            <span className="co-qty">{t("checkout.summary.quantity", { quantity: line.quantity })}</span>
            <span>
              <b>{line.name}</b>
              {line.options_text ? <span className="m">{line.options_text}</span> : null}
            </span>
            <span className="p">{formatCents(line.amount_cents, locale)}</span>
          </li>
        ))}
      </ul>
      {canEdit ? (
        <button type="button" className="chg" disabled={editing} aria-busy={editing || undefined} onClick={onEdit}>
          {editing ? <span className="sp" aria-hidden="true" /> : null}{t("checkout.summary.editOrder")}
        </button>
      ) : null}
    </>
  );
}

function Row({ label, value, note }: { readonly label: string; readonly value: string; readonly note?: ReactNode }) {
  return (
    <div className="bill-r">
      <dt>{label}{note ? <span className="co-sub">{note}</span> : null}</dt>
      <dd><Amount value={value} /></dd>
    </div>
  );
}

function Bill({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const q = review.quote;
  const money = (c: number) => formatCents(c, locale);
  const delivery = q.fulfillment === "DELIVERY";
  const range = q.delivery_fee_range_cents; // PROVISIONAL: shown as a range, total at its top (06 §5.7)
  return (
    <>
      <dl className="co-bill">
        <Row label={t("common.money.subtotal")} value={money(q.subtotal_cents)} />
        {q.discount_cents > 0 ? <Row label={t("common.money.discount")} value={formatCents(-q.discount_cents, locale, { signed: true })} /> : null}
        {q.service_fee_cents > 0 ? <Row label={t("common.money.serviceFee")} value={money(q.service_fee_cents)} note={t("checkout.breakdown.serviceFeeNote")} /> : null}
        {range ? (
          <Row label={t("common.money.delivery")} value={t("checkout.breakdown.deliveryRange", { low: money(range[0]), high: money(range[1]) })}
            note={t("checkout.breakdown.deliveryRangeNote")} />
        ) : delivery || q.delivery_fee_cents > 0 ? <Row label={t("common.money.delivery")} value={money(q.delivery_fee_cents)} /> : null}
        {q.tax_breakdown.map((tax) => (
          <Row key={`${tax.type}-${tax.rate_ppm}`} label={t("checkout.breakdown.taxLabel", { type: tax.type, rate: formatTaxRate(tax.rate_ppm, locale) })} value={money(tax.tax_cents)} />
        ))}
        {delivery || q.tip_cents > 0 ? <Row label={t("common.money.tip")} value={money(q.tip_cents)} /> : null}
        {q.credit_cents ? <Row label={t("common.money.credit")} value={formatCents(-q.credit_cents, locale, { signed: true })} /> : null}
        <div className="bill-t">
          <dt>{t(range ? "checkout.breakdown.totalUpTo" : "checkout.breakdown.total")}</dt>
          <dd><Amount value={money(q.total_cents)} /></dd>
        </div>
      </dl>
      <p className="co-allin">{t("checkout.breakdown.allIn")}</p>
    </>
  );
}

/** Phone only: the order under the title. Open at first, so the lines are read before anything is paid. */
export function PhoneOrder({ review, ...edit }: EditOrderProps & { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const sub = useOrderSub(review);
  return (
    <section className="sum" aria-label={t("checkout.summary.title")}>
      <button type="button" className="sum-h" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setOpen((o) => !o)}>
        <StoreMark name={review.store.name} />
        <span className="tx"><b>{review.store.name}</b><span className="m">{sub}</span></span>
        {/* Said by the bill below; kept out of the button's name, so only a button that pays names an amount. */}
        <span className="tot" aria-hidden="true"><Amount value={formatCents(review.quote.total_cents, locale)} /></span>
        <Icon icon={ArrowDown01Icon} className="i chev" />
      </button>
      {open ? <div className="sum-b" id={bodyId}><OrderLines review={review} {...edit} /></div> : null}
    </section>
  );
}

/** Phone only: the bill is further down the page than the test card's buttons, so its total is said right above them. */
export function PhoneTotal({ review }: { readonly review: CheckoutReview }) {
  const t = useT();
  const locale = useLocale();
  const q = review.quote;
  return (
    <p className="co-tot">
      <span>{t(q.delivery_fee_range_cents ? "checkout.breakdown.totalUpTo" : "checkout.breakdown.total")}</span>
      <span>{formatCents(q.total_cents, locale)}</span>
    </p>
  );
}

interface ReceiptProps extends EditOrderProps {
  readonly review: CheckoutReview;
  /** True until React runs: nothing in it can be used before then (features/page-start). */
  readonly inert: boolean;
  /** The receipt's notices and its one button; not drawn on a phone, where the bar at the bottom has them. */
  readonly action: ReactNode;
  /** The small print under the button. */
  readonly fine: ReactNode;
}

/** The right column: the restaurant, the lines, the bill, the button. On a phone only the bill and the small print. */
export function Receipt({ review, inert, action, fine, ...edit }: ReceiptProps) {
  const t = useT();
  const sub = useOrderSub(review);
  const titleId = useId();
  return (
    <section className="co-r" aria-labelledby={titleId} inert={inert}>
      <h2 id={titleId} className="co-bill-h">{t("pay.bill.title")}</h2>
      <div className="hd">
        <StoreMark name={review.store.name} />
        <div><p className="nm">{review.store.name}</p><p className="m">{sub}</p></div>
      </div>
      <div className="lns"><OrderLines review={review} {...edit} /></div>
      <Bill review={review} />
      <div className="co-act">{action}</div>
      {fine}
    </section>
  );
}
