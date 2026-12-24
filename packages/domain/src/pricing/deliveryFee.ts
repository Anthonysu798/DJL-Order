// Delivery money rules that sit around priceCart (specs/05 §3.3–3.4, §4.3). All integer cents.
// - customerDeliveryFee: the provider's quote minus what the restaurant chose to fund (05 §3.4). The subsidy goes into
//   the application fee (04 §3), so the platform never funds it.
// - estimateRange: postal-code-only ESTIMATE from the price bands (05 §3.3); never an exact fee.
// - absorbDrift: price drift at dispatch (EC-121): up to $1.00 is paid by whoever the courier bills, never by the customer.
import { DomainError } from "../errors.ts";
import { type Cents, assertNonNegative } from "../money/index.ts";

export interface DeliveryFeeInput {
  readonly providerFeeCents: Cents;
  /** stores.delivery_subsidy_cents (0..2000). */
  readonly subsidyCapCents: Cents;
  /** stores.free_delivery_threshold_cents; null = never free. */
  readonly freeThresholdCents: Cents | null;
  /** Food subtotal after discount, pre-tax. */
  readonly foodAfterDiscountCents: Cents;
}

export interface DeliveryFee {
  readonly customerFeeCents: Cents;
  readonly restaurantSubsidyCents: Cents;
}

export function customerDeliveryFee(i: DeliveryFeeInput): DeliveryFee {
  const fee = assertNonNegative(i.providerFeeCents, "provider fee");
  const cap = assertNonNegative(i.subsidyCapCents, "subsidy");
  const free = i.freeThresholdCents !== null && i.foodAfterDiscountCents >= i.freeThresholdCents;
  const subsidy = free ? fee : (cap < fee ? cap : fee);
  return { customerFeeCents: fee - subsidy, restaurantSubsidyCents: subsidy };
}

export interface PriceBand {
  readonly minKm: number;
  readonly maxKm: number;
  readonly lowCents: Cents;
  readonly highCents: Cents;
}

/** Band containing `km` (min ≤ km < max; the last band includes its max). Null when no band covers it. */
export function estimateRange(bands: readonly PriceBand[], km: number): { lowCents: Cents; highCents: Cents } | null {
  if (!Number.isFinite(km) || km < 0) throw new DomainError("INVALID_AMOUNT", "Distance must be a non-negative number");
  const sorted = [...bands].sort((a, b) => a.minKm - b.minKm);
  const last = sorted[sorted.length - 1];
  const band = sorted.find((b) => km >= b.minKm && km < b.maxKm) ?? (last && km === last.maxKm ? last : undefined);
  return band ? { lowCents: band.lowCents, highCents: band.highCents } : null;
}

/** Widest range for anywhere inside a zone of `radiusKm` (no location known yet): lowest low to highest high. */
export function zoneRange(bands: readonly PriceBand[], radiusKm: number): { lowCents: Cents; highCents: Cents } | null {
  const [first, ...rest] = bands.filter((b) => b.minKm < radiusKm);
  if (!first) return null;
  let low = first.lowCents;
  let high = first.highCents;
  for (const b of rest) {
    if (b.lowCents < low) low = b.lowCents;
    if (b.highCents > high) high = b.highCents;
  }
  return { lowCents: low, highCents: high };
}

export const MAX_ABSORBED_DRIFT_CENTS = 100n;

/** EC-121 / DLV-011/012: a re-quote at dispatch is accepted when it is at most $1.00 above what the order paid for. On the
 *  restaurant's own account it pays the difference, and `agreedCents` is a larger rise it said yes to on the board. */
export function absorbDrift(
  paidProviderFeeCents: Cents, newProviderFeeCents: Cents, agreedCents: Cents = 0n,
): { ok: true; absorbedCents: Cents } | { ok: false; riseCents: Cents } {
  const diff = newProviderFeeCents - paidProviderFeeCents;
  const most = agreedCents > MAX_ABSORBED_DRIFT_CENTS ? agreedCents : MAX_ABSORBED_DRIFT_CENTS;
  if (diff > most) return { ok: false, riseCents: diff };
  return { ok: true, absorbedCents: diff > 0n ? diff : 0n };
}
