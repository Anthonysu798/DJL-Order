// What was bought and charged, and by whom: the customer's receipt, and the same sheet inside a restaurant's record for the bank.
"use client";
import type { OrderReceipt } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { AmountRow, cn } from "@maple/ui";
import { formatTaxRate } from "../checkout/index.ts";
import { displayPhone } from "../phone-number/index.ts";
import { PAGE_TITLE } from "../plain-page/index.ts";
import { cardName } from "./paymentLine.ts";

function Amounts({ r, flat }: { readonly r: OrderReceipt; readonly flat: boolean }) {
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
      {r.credit_cents ? <AmountRow label={t("common.money.credit")} value={formatCents(-r.credit_cents, locale, { signed: true })} /> : null}
      <AmountRow strong className={flat ? "m-bottom-line mt-3" : undefined} label={t("common.money.total")} value={money(r.total_cents)} />
      </dl>
      <p className="mt-3 text-sm text-ink-muted">{paid === "charged" && r.card ? t("track.receipt.chargedTo", { card: cardName(t, r.card) }) : t(`track.receipt.${paid}`)}</p>
      {r.refunds.length > 0 ? <dl>{r.refunds.map((x) => <AmountRow key={x.at} label={t("track.receipt.refund", { date: formatScheduled(x.at, locale, r.store_timezone, true) })} value={formatCents(-x.amount_cents, locale, { signed: true })} />)}</dl> : null}
    </div>
  );
}

/** `title`: the heading level that fits the page it is on. `flat`: on a plain page, without the slip of paper around it. */
export function ReceiptSheet({ r, title: Title = "h1", flat = false }: { readonly r: OrderReceipt; readonly title?: "h1" | "h3"; readonly flat?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const s = r.seller;
  return (
    <article className={cn("flex flex-col gap-6", !flat && "m-paper m-torn px-5 pt-6 sm:px-8 sm:pt-8 print:p-0")}>
      <header>
        <Title className={flat ? PAGE_TITLE : "font-display text-[32px] leading-tight font-medium tracking-[-0.02em] break-words text-ink"}>{s.store_name}</Title>
        <p className="m-tnum mt-1 text-[15px] text-ink-muted">{t("track.orderCode", { code: r.short_code })} · <time dateTime={r.placed_at}>{formatScheduled(r.placed_at, locale, r.store_timezone, true)}</time></p>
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
      <Amounts r={r} flat={flat} />
      <footer className="text-sm break-words text-ink-muted">
        <p>{t("track.receipt.soldBy", { name: s.legal_name })}</p>
        <p>{s.address}</p>
        {s.phone ? <p className="m-tnum">{t("track.receipt.phone", { number: displayPhone(s.phone) })}</p> : null}
        {s.gst_hst_number ? <p className="m-tnum">{t("track.receipt.gst", { number: s.gst_hst_number })}</p> : null}
        {s.qst_number ? <p className="m-tnum">{t("track.receipt.qst", { number: s.qst_number })}</p> : null}
        <p className="mt-2">{t("track.receipt.collects")}</p>
        {r.terms_version ? <a href={`/legal/terms?v=${encodeURIComponent(r.terms_version)}`} className="mt-1 inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:text-ink">{t("track.receipt.terms", { version: r.terms_version })}</a> : null}
      </footer>
    </article>
  );
}
