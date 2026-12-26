// The card beside the status (07 UX-007): what was ordered, the all-in total, what happened to the card, and where to
// go next (the receipt, help, cancel, order again). The tracking API gives one line of items and the total, so there
// are no item rows and no subtotal here; the itemised bill is the receipt. Money is the server's `total_cents`, only
// formatted (AGENTS §5).
"use client";
import { formatCents, formatClock, useLocale, useT } from "@maple/i18n";
import { ArrowRight01Icon, Icon } from "@maple/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { paymentLine } from "./paymentLine.ts";
import type { TrackedOrder, TrackingView } from "./trackingModel.ts";

export interface OrderBillProps {
  readonly orderId: string;
  readonly order: TrackedOrder;
  readonly view: TrackingView;
  readonly timeZone: string;
  /** The row that opens the cancel step, while the server still allows it. */
  readonly cancel: ReactNode;
  /** "Order again", for a signed-in customer. */
  readonly again: ReactNode;
}

export function OrderBill({ orderId, order, view, timeZone, cancel, again }: OrderBillProps) {
  const t = useT();
  const locale = useLocale();
  const total = formatCents(order.total_cents, locale);
  // The receipt says what was charged, so it waits until something was.
  const receipt = order.charged === "AUTHORIZED_HOLD" || order.charged === "NOT_CHARGED" ? null : `/o/${orderId}/receipt`;
  const arrow = <Icon icon={ArrowRight01Icon} className="i s" />;
  return (
    <aside className="side" aria-labelledby="track-bill">
      <h2 id="track-bill" className="side-h">{t("track.summary.title")}</h2>
      {order.placed_at ? <p className="m">{t("track.placedAt", { time: formatClock(order.placed_at, locale, timeZone) })}</p> : null}
      <p className="side-items">{order.items_summary}</p>
      {order.credit_cents ? <div className="bill-r"><span>{t("common.money.credit")}</span><span>{formatCents(-order.credit_cents, locale, { signed: true })}</span></div> : null}
      <div className="bill-t"><span>{t("track.summary.total")}</span><span>{total}</span></div>
      <p className="m side-pay">{paymentLine(t, view.payment, total, order.card)}</p>
      <div className="side-links">
        {receipt ? <Link href={receipt} className="hrow">{t("tracking.links.receipt")}{arrow}</Link> : null}
        <Link href={`/help/orders/${orderId}`} className="hrow">{t("tracking.links.problem")}{arrow}</Link>
        {cancel}
      </div>
      {again}
    </aside>
  );
}
