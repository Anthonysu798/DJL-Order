// The receipt email as plain text, from the same words as the receipt page. Every amount is the order's own; nothing here adds up.
import type { RenderReceipt } from "@maple/core";
import { formatCents, formatScheduled, getTranslator, LEGAL_PAGES, termsText, type Locale, type MessageKey } from "@maple/i18n/server";

type OrderReceipt = Parameters<RenderReceipt>[1];

const rate = (ppm: number, locale: Locale) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 3 }).format(ppm / 1_000_000);

function amounts(r: OrderReceipt, locale: Locale): string[] {
  const t = getTranslator(locale);
  const line = (label: string, cents: number) => `${label}: ${formatCents(cents, locale)}`;
  return [
    line(t("common.money.subtotal"), r.subtotal_cents),
    ...(r.discount_cents > 0 ? [line(t("common.money.discount"), -r.discount_cents)] : []),
    ...(r.service_fee_cents > 0 ? [line(t("common.money.serviceFee"), r.service_fee_cents)] : []),
    ...(r.fulfillment === "DELIVERY" ? [line(t("common.money.delivery"), r.delivery_fee_cents)] : []),
    ...r.taxes.map((x) => line(t("track.receipt.taxes", { type: x.type, rate: rate(x.rate_ppm, locale) }), x.tax_cents)),
    ...(r.taxes.length === 0 && r.tax_cents > 0 ? [line(t("common.money.tax"), r.tax_cents)] : []),
    ...(r.tip_cents > 0 ? [line(t("common.money.tip"), r.tip_cents)] : []),
    ...(r.credit_cents ? [line(t("common.money.credit"), -r.credit_cents)] : []),
    line(t("common.money.total"), r.total_cents),
  ];
}

/** The words they agreed to at Pay, by their version; the email is their copy when the page changes. */
function agreement(version: string | null, locale: Locale, email: string): string[] {
  const shown = termsText(version ?? undefined, locale);
  const t = getTranslator(locale);
  const part = (page: "terms" | "refunds") => LEGAL_PAGES[page].flatMap((s) =>
    [`${shown.t(`legal.${page}.${s}.title` as MessageKey)}\n${shown.t(`legal.${page}.${s}.body` as MessageKey, { email })}`]);
  return [t("notify.receipt.terms", { version: shown.version }), ...part("terms"), shown.t("legal.refunds.title"), ...part("refunds")];
}

export const receiptText = (supportEmail: string): RenderReceipt => (locale, r, vars) => {
  const t = getTranslator(locale);
  const s = r.seller;
  const items = r.lines.map((l) => [
    `${l.quantity} × ${l.name}  ${formatCents(l.line_cents, locale)}`, ...(l.options.length > 0 ? [`   ${l.options.join(", ")}`] : []),
    ...(l.removed > 0 ? [`   ${t("track.receipt.removed", { quantity: l.removed })}`] : []),
  ].join("\n"));
  const seller = [
    t("track.receipt.soldBy", { name: s.legal_name === s.store_name ? s.legal_name : `${s.legal_name} (${s.store_name})` }), s.address,
    ...(s.phone ? [t("track.receipt.phone", { number: s.phone })] : []),
    ...(s.gst_hst_number ? [t("track.receipt.gst", { number: s.gst_hst_number })] : []), ...(s.qst_number ? [t("track.receipt.qst", { number: s.qst_number })] : []),
    t("track.receipt.collects"),
  ];
  return {
    subject: t("notify.receipt.subject", { code: r.short_code, store: s.store_name }),
    body: [
      t("notify.receipt.intro", { name: vars.name, store: s.store_name, code: r.short_code, track_url: vars.track_url }),
      `${t("receipt.facts.placed")}: ${formatScheduled(r.placed_at, locale, r.store_timezone, true)}`,
      items.join("\n"), amounts(r, locale).join("\n"), seller.join("\n"), ...agreement(r.terms_version, locale, supportEmail),
    ].join("\n\n"),
  };
};
