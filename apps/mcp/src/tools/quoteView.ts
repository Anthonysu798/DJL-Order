// QuoteView (core) → quote_order output (06 §5.8). display_text is the breakdown the agent must show verbatim; every
// amount is a server value formatted with @maple/i18n, never recomputed here.
import type { McpLocale, QuoteOrderOutput, QuoteView } from "@maple/contracts";
import { formatCents, formatClock, getTranslator } from "@maple/i18n/server";

const percent = (ppm: number): string => String(Math.round(ppm / 100) / 100);

function taxLabel(q: QuoteView, locale: McpLocale): string {
  const t = getTranslator(locale);
  const label = q.tax_breakdown.map((b) => t("agent.quote.taxLabel", { type: b.type, rate: percent(b.rate_ppm) })).join(" + ");
  return label.length > 0 ? label.slice(0, 40) : t("agent.quote.tax");
}

function minutesLeft(q: QuoteView, now: Date): number {
  return Math.max(1, Math.round((Date.parse(q.expires_at) - now.getTime()) / 60_000));
}

export function displayText(q: QuoteView, locale: McpLocale): string {
  const t = getTranslator(locale);
  const money = (c: number) => formatCents(c, locale);
  const rows = q.lines.map((l) => `${l.quantity} × ${l.name}${l.options_text ? ` (${l.options_text})` : ""}   ${money(l.amount_cents)}`);
  if (q.discount_cents > 0) rows.push(`${t("agent.quote.discount")}   -${money(q.discount_cents)}`);
  if (q.service_fee_cents > 0) rows.push(`${t("agent.quote.service")}   ${money(q.service_fee_cents)}`);
  const range = q.delivery_fee_range_cents;
  if (range) rows.push(`${t("agent.quote.deliveryRange", { low: money(range[0]), high: money(range[1]) })}   ${money(q.delivery_fee_cents)}`);
  else if (q.delivery_fee_cents > 0) rows.push(`${t("agent.quote.delivery")}   ${money(q.delivery_fee_cents)}`);
  rows.push(`${taxLabel(q, locale)}   ${money(q.tax_cents)}`);
  if (q.tip_cents > 0) rows.push(`${t("agent.quote.tip")}   ${money(q.tip_cents)}`);
  if (q.credit_cents) rows.push(`${t("agent.quote.credit")}   -${money(q.credit_cents)}`);
  rows.push(`${t(range ? "agent.quote.totalUpTo" : "agent.quote.total")}   ${money(q.total_cents)} CAD`); // 06 §5.8: PROVISIONAL
  return rows.join("\n").slice(0, 2_000);
}

export function quoteOutput(q: QuoteView, locale: McpLocale, timeZone?: string): QuoteOrderOutput {
  return {
    quote_id: q.quote_id, quote_hash: q.quote_hash, quote_kind: q.quote_kind, expires_at: q.expires_at,
    lines: q.lines.map((l) => ({ name: l.name, quantity: l.quantity, options_text: l.options_text, amount_cents: l.amount_cents })),
    subtotal_cents: q.subtotal_cents, discount_cents: q.discount_cents, service_fee_cents: q.service_fee_cents,
    service_fee_payer: q.service_fee_payer, delivery_fee_cents: q.delivery_fee_cents,
    ...(q.delivery_fee_range_cents ? { delivery_fee_range_cents: q.delivery_fee_range_cents } : {}), tax_cents: q.tax_cents,
    tax_label: taxLabel(q, locale), tip_cents: q.tip_cents, ...(q.credit_cents ? { credit_cents: q.credit_cents } : {}), total_cents: q.total_cents, currency: "CAD",
    estimated_ready_at: q.estimated_ready_at,
    ...(q.estimated_ready_at && timeZone ? { ready_at_local: formatClock(q.estimated_ready_at, locale, timeZone) } : {}), price_promise: getTranslator(locale)("agent.quote.pricePromise"),
    display_text: displayText(q, locale),
  };
}

export function quoteSummary(q: QuoteView, locale: McpLocale, now: Date): string {
  const money = (c: number) => formatCents(c, locale);
  const range = q.delivery_fee_range_cents;
  if (range) return getTranslator(locale)("agent.quote.provisional", { low: money(range[0]), high: money(range[1]) });
  return getTranslator(locale)("agent.quote.summary", {
    total: money(q.total_cents), fees: money(q.service_fee_cents + q.delivery_fee_cents), tax: money(q.tax_cents), minutes: minutesLeft(q, now),
  });
}
