// QUOTE-003 expiry, QUOTE-007 diff, and the Stripe line items that must add up to the quote total (04 §4).
import { DomainError } from "../errors.ts";
import { MINUTE_MS } from "../clock/index.ts";
import { toJsonCents } from "../money/index.ts";
import { allocateProRata } from "../pricing/index.ts";
import type { QuoteBody } from "./quoteBody.ts";

export const QUOTE_TTL_MS = 15 * MINUTE_MS;

export interface QuoteExpiryInput {
  readonly now: Date;
  /** When the store stops taking this fulfillment today; null = no close in sight. */
  readonly closesAt: Date | null;
  readonly prepMinutes: number;
  readonly deliveryQuoteExpiresAt: Date | null;
}

export interface QuoteExpiry {
  readonly expiresAt: Date;
  /** True when the kitchen cannot finish before closing: the caller refuses with STORE_CLOSED. */
  readonly closingSoon: boolean;
}

/** expires_at = min(now + 15 min, delivery quote expiry, closes_at − prep time). */
export function quoteExpiry(input: QuoteExpiryInput): QuoteExpiry {
  const candidates = [input.now.getTime() + QUOTE_TTL_MS];
  if (input.deliveryQuoteExpiresAt) candidates.push(input.deliveryQuoteExpiresAt.getTime());
  if (input.closesAt) candidates.push(input.closesAt.getTime() - input.prepMinutes * MINUTE_MS);
  const at = Math.min(...candidates);
  return { expiresAt: new Date(at), closingSoon: at <= input.now.getTime() };
}

export type QuoteDiffField = "lines" | "service_fee" | "delivery_fee" | "tax" | "tip" | "discount" | "credit";

export interface QuoteDiff {
  readonly changed: boolean;
  readonly increased: boolean;
  readonly totalBeforeCents: number;
  readonly totalAfterCents: number;
  readonly fields: readonly QuoteDiffField[];
}

function linesKey(q: QuoteBody): string {
  return JSON.stringify(q.lines.map((l) => [l.item_key, l.qty, l.subtotal_cents, l.options.map((o) => [o.option_key, o.qty])]));
}

/** QUOTE-007: what changed. Any increase needs a fresh confirmation from the customer before paying. */
export function diffQuotes(before: QuoteBody, after: QuoteBody): QuoteDiff {
  const fields: QuoteDiffField[] = [];
  if (linesKey(before) !== linesKey(after)) fields.push("lines");
  if (before.service_fee_cents !== after.service_fee_cents) fields.push("service_fee");
  if (before.delivery_fee_cents !== after.delivery_fee_cents) fields.push("delivery_fee");
  if (before.tax_cents !== after.tax_cents) fields.push("tax");
  if (before.tip_cents !== after.tip_cents) fields.push("tip");
  if (before.discount_cents !== after.discount_cents) fields.push("discount");
  if ((before.credit_cents ?? 0) !== (after.credit_cents ?? 0)) fields.push("credit");
  return {
    changed: fields.length > 0 || before.total_cents !== after.total_cents,
    increased: after.total_cents > before.total_cents,
    totalBeforeCents: before.total_cents,
    totalAfterCents: after.total_cents,
    fields,
  };
}

export type ChargeLineKind = "ITEM" | "SERVICE_FEE" | "DELIVERY" | "TAX" | "TIP";

export interface ChargeLine {
  readonly kind: ChargeLineKind;
  /** Item name, or a tax label like "HST 13%"; fees and tips are labelled by the caller in the customer's locale. */
  readonly label: string;
  readonly unitAmountCents: number;
  readonly quantity: number;
}

function rateLabel(ratePpm: number): string {
  const whole = Math.floor(ratePpm / 10_000);
  const frac = String(ratePpm % 10_000).padStart(4, "0").replace(/0+$/u, "");
  return frac ? `${whole}.${frac}%` : `${whole}%`;
}

/** Stripe takes no negative line, so a credit comes off every line in proportion; a line it used up is left out. */
function lessCredit(lines: readonly ChargeLine[], creditCents: number): ChargeLine[] {
  const amounts = lines.map((l) => BigInt(l.unitAmountCents) * BigInt(l.quantity));
  const off = allocateProRata(BigInt(creditCents), amounts);
  return lines.map((l, i) => ({
    ...l, label: l.kind === "ITEM" && l.quantity > 1 ? `${l.label} × ${l.quantity}` : l.label,
    unitAmountCents: toJsonCents((amounts[i] ?? 0n) - (off[i] ?? 0n)), quantity: 1,
  })).filter((l) => l.unitAmountCents > 0);
}

/**
 * Checkout Session line items, in receipt order: food lines, service fee, delivery, taxes, tip. They must sum to
 * the quote total exactly, or we refuse to create the session (a wrong charge is worse than no charge).
 */
export function chargeLines(q: QuoteBody): ChargeLine[] {
  const full: ChargeLine[] = q.lines.map((l) => {
    const net = l.subtotal_cents - l.discount_cents;
    // With no discount the unit price is exact; otherwise charge the line once at its net amount.
    return l.discount_cents === 0
      ? { kind: "ITEM", label: l.name, unitAmountCents: l.unit_cents, quantity: l.qty }
      : { kind: "ITEM", label: `${l.name} × ${l.qty}`, unitAmountCents: net, quantity: 1 };
  });
  if (q.service_fee_cents > 0) full.push({ kind: "SERVICE_FEE", label: "SERVICE_FEE", unitAmountCents: q.service_fee_cents, quantity: 1 });
  if (q.delivery_fee_cents > 0) full.push({ kind: "DELIVERY", label: "DELIVERY", unitAmountCents: q.delivery_fee_cents, quantity: 1 });
  for (const t of q.tax_breakdown) full.push({ kind: "TAX", label: `${t.type} ${rateLabel(t.rate_ppm)}`, unitAmountCents: t.tax_cents, quantity: 1 });
  if (q.tip_cents > 0) full.push({ kind: "TIP", label: "TIP", unitAmountCents: q.tip_cents, quantity: 1 });
  const out = q.credit_cents ? lessCredit(full, q.credit_cents) : full;
  const sum = out.reduce((n, l) => n + l.unitAmountCents * l.quantity, 0);
  if (sum !== q.total_cents) {
    throw new DomainError("LINE_ITEMS_MISMATCH", "Charge lines do not add up to the quote total", { sum, total: q.total_cents });
  }
  return out;
}
