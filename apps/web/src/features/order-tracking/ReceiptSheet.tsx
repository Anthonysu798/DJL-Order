// What was bought and charged, and by whom: the customer's receipt, and the same sheet inside a restaurant's record for the
// bank. Drawn as the guest check of the approved design (the bill card of the order and checkout boards). Every amount is
// the server's (GET /v1/orders/{id}/receipt): nothing here adds, rounds or works one out.
"use client";
import type { OrderReceipt } from "@maple/contracts";
import { formatCents, formatScheduled, useLocale, useT } from "@maple/i18n";
import { Icon, Store01Icon } from "@maple/ui";
import type { ReactNode } from "react";
import { formatTaxRate } from "../checkout/index.ts";
import { displayPhone } from "../phone-number/index.ts";
import { cardName } from "./paymentLine.ts";
import "./styles/receipt.css";

function Row({ label, value }: { readonly label: string; readonly value: ReactNode }) {
  return <div className="bill-r"><dt>{label}</dt><dd>{value}</dd></div>;
}

function Lines({ lines }: { readonly lines: OrderReceipt["lines"] }) {
  const t = useT();
  const locale = useLocale();
  if (lines.length === 0) return null;
  return (
    <ul className="rcp-lns" aria-label={t("receipt.items")}>
      {lines.map((l, i) => (
        <li key={`${i}-${l.name}`} className="ln">
          <span className="rcp-q">{t("checkout.summary.quantity", { quantity: l.quantity })}</span>
          <span className="rcp-it">
            <b>{l.name}</b>
            {l.options.length > 0 ? <span className="m">{l.options.join(", ")}</span> : null}
            {l.removed > 0 ? <span className="m">{t("track.receipt.removed", { quantity: l.removed })}</span> : null}
          </span>
          <span className="p">{formatCents(l.line_cents, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

function Amounts({ r }: { readonly r: OrderReceipt }) {
  const t = useT();
  const locale = useLocale();
  const money = (c: number) => formatCents(c, locale);
  const less = (c: number) => formatCents(-c, locale, { signed: true });
  return (
    <dl className="rcp-sums">
      <Row label={t("common.money.subtotal")} value={money(r.subtotal_cents)} />
      {r.discount_cents > 0 ? <Row label={t("common.money.discount")} value={less(r.discount_cents)} /> : null}
      {r.service_fee_cents > 0 ? <Row label={t("common.money.serviceFee")} value={money(r.service_fee_cents)} /> : null}
      {r.fulfillment === "DELIVERY" ? <Row label={t("common.money.delivery")} value={money(r.delivery_fee_cents)} /> : null}
      {r.taxes.map((x) => <Row key={`${x.type}-${x.rate_ppm}`} label={t("track.receipt.taxes", { type: x.type, rate: formatTaxRate(x.rate_ppm, locale) })} value={money(x.tax_cents)} />)}
      {/* An order from before the tax was kept line by line still says what the tax was. */}
      {r.taxes.length === 0 && r.tax_cents > 0 ? <Row label={t("common.money.tax")} value={money(r.tax_cents)} /> : null}
      {r.tip_cents > 0 ? <Row label={t("common.money.tip")} value={money(r.tip_cents)} /> : null}
      {r.credit_cents ? <Row label={t("common.money.credit")} value={less(r.credit_cents)} /> : null}
      <div className="bill-t"><dt>{t("common.money.total")}</dt><dd>{money(r.total_cents)}</dd></div>
    </dl>
  );
}

/** What happened to the card, in the words the order page uses, then each refund with its day. */
function Paid({ r }: { readonly r: OrderReceipt }) {
  const t = useT();
  const locale = useLocale();
  const paid = r.charged === "AUTHORIZED_HOLD" ? "held" : r.charged === "NOT_CHARGED" ? "notCharged" : "charged";
  return (
    <>
      <p className="m rcp-pay">{paid === "charged" && r.card ? t("track.receipt.chargedTo", { card: cardName(t, r.card) }) : t(`track.receipt.${paid}`)}</p>
      {r.refunds.length > 0 ? (
        <div className="rcp-ref">
          <p className="rcp-cap">{t("receipt.refunds")}</p>
          <dl>
            {r.refunds.map((x, i) => (
              <Row key={`${i}-${x.at}`} label={t("track.receipt.refund", { date: formatScheduled(x.at, locale, r.store_timezone, true) })} value={formatCents(-x.amount_cents, locale, { signed: true })} />
            ))}
          </dl>
        </div>
      ) : null}
    </>
  );
}

/** The restaurant is the seller and collects the tax (04 §3.1): its legal name, where it is, and its tax numbers. */
function Seller({ r }: { readonly r: OrderReceipt }) {
  const t = useT();
  const s = r.seller;
  return (
    <footer className="rcp-seller">
      <p>{t("track.receipt.soldBy", { name: s.legal_name })}</p>
      <p>{s.address}</p>
      {s.phone ? <p>{t("track.receipt.phone", { number: displayPhone(s.phone) })}</p> : null}
      {s.gst_hst_number ? <p>{t("track.receipt.gst", { number: s.gst_hst_number })}</p> : null}
      {s.qst_number ? <p>{t("track.receipt.qst", { number: s.qst_number })}</p> : null}
      <p className="rcp-note">{t("track.receipt.collects")}</p>
      {r.terms_version ? <a href={`/legal/terms?v=${encodeURIComponent(r.terms_version)}`} className="rcp-terms">{t("track.receipt.terms", { version: r.terms_version })}</a> : null}
    </footer>
  );
}

/**
 * `title`: the heading level that fits the page it is on. `flat`: inside something that already frames it (the receipt
 * page's own card); without it the sheet is a card of its own and brings the customer look with it, so it reads the same
 * in a restaurant's record for the bank, which is outside the customer frame.
 */
export function ReceiptSheet({ r, title: Title = "h1", flat = false }: { readonly r: OrderReceipt; readonly title?: "h1" | "h3"; readonly flat?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const sheet = (
    <article className={flat ? "rcp" : "rcp rcp-card"}>
      <header className="rcp-hd">
        <span className="rcp-logo" aria-hidden="true"><Icon icon={Store01Icon} className="i" /></span>
        <div className="rcp-id">
          <Title className="rcp-n">{r.seller.store_name}</Title>
          <p className="m">{t("receipt.title")}</p>
        </div>
      </header>
      <dl className="rcp-facts">
        <Row label={t("receipt.facts.order")} value={r.short_code} />
        <Row label={t("receipt.facts.placed")} value={<time dateTime={r.placed_at}>{formatScheduled(r.placed_at, locale, r.store_timezone, true)}</time>} />
        <Row label={t("receipt.facts.how")} value={t(r.fulfillment === "DELIVERY" ? "checkout.store.delivery" : "checkout.store.pickup")} />
      </dl>
      <Lines lines={r.lines} />
      <Amounts r={r} />
      <Paid r={r} />
      <Seller r={r} />
    </article>
  );
  return flat ? sheet : <div className="cx rcp-solo">{sheet}</div>;
}
