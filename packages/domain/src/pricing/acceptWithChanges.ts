// Accept with changes (04 §6, 08 §4.3): the restaurant removes lines at acceptance and the customer is charged less.
// Food, discount allocation and food tax are recomputed by priceCart; service fee, delivery fee and tip stay as
// quoted, and the application fee stays as quoted (it is a fee on the order, not on the food). The change is refused
// when the food reduction is over half of the food subtotal: the restaurant should reject instead.
import { DomainError } from "../errors.ts";
import type { Cents } from "../money/index.ts";
import { priceCart } from "./priceCart.ts";
import type { PriceCartInput, PricedQuote } from "./types.ts";

export interface RepriceInput {
  /** The inputs the order was quoted with. */
  readonly base: PriceCartInput;
  readonly original: PricedQuote;
  /** lineId → units removed. */
  readonly removals: ReadonlyMap<string, number>;
}

export interface RepriceResult {
  readonly priced: PricedQuote;
  readonly captureCents: Cents;
  readonly applicationFeeCents: Cents;
  readonly reductionCents: Cents;
  readonly lines: readonly { readonly lineId: string; readonly qty: number }[];
}

function keptLines(base: PriceCartInput, removals: ReadonlyMap<string, number>) {
  if (removals.size === 0) throw new DomainError("INVALID_QUANTITY", "Remove at least one item, or accept as is");
  const known = new Set(base.lines.map((l) => l.lineId));
  for (const [lineId, qty] of removals) {
    if (!known.has(lineId)) throw new DomainError("LINE_NOT_FOUND", "That item is not on this order", { line_id: lineId });
    const ordered = base.lines.find((l) => l.lineId === lineId)?.qty ?? 0;
    if (!Number.isInteger(qty) || qty < 1 || qty > ordered) throw new DomainError("INVALID_QUANTITY", "Remove between one and all units of a line", { line_id: lineId });
  }
  return base.lines.map((l) => ({ ...l, qty: l.qty - (removals.get(l.lineId) ?? 0) })).filter((l) => l.qty > 0);
}

export function repriceAfterRemovals(input: RepriceInput): RepriceResult {
  const { base, original } = input;
  const lines = keptLines(base, input.removals);
  const tooLarge = () => new DomainError("CHANGES_TOO_LARGE", "Too many changes. Please reject instead", { max_reduction_percent: 50 });
  if (lines.length === 0) throw tooLarge();
  const keptSubtotal = priceCart({ ...base, lines, discountCents: 0n }).subtotalCents;
  const discount = (base.discountCents ?? 0n) < keptSubtotal ? (base.discountCents ?? 0n) : keptSubtotal;
  const priced = priceCart({ ...base, tip: undefined, lines, discountCents: discount, ...(original.tipCents > 0n ? { tip: { amountCents: original.tipCents } } : {}) });
  if ((original.subtotalCents - priced.subtotalCents) * 2n > original.subtotalCents) throw tooLarge();
  if (priced.totalCents < original.applicationFeeCents) throw tooLarge(); // the fee must still fit in the charge
  return {
    priced, captureCents: priced.totalCents, applicationFeeCents: original.applicationFeeCents,
    reductionCents: original.totalCents - priced.totalCents, lines: lines.map((l) => ({ lineId: l.lineId, qty: l.qty })),
  };
}
