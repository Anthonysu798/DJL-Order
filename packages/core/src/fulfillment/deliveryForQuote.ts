// The delivery part of an order quote (03 §2 step 6, 06 §5.8). With an EXACT option id → FINAL (address known, payable);
// without → PROVISIONAL (fee range, priced at the top, finalized on the checkout page). Runs inside the quote's tx:
// no provider call here — EXACT options were quoted beforehand by quoteExactOptions.
import type { CourierProvider } from "@maple/adapters";
import { AppError } from "@maple/contracts";
import type { CourierBilledTo, QuoteDeliveryInput } from "@maple/domain";
import type { PoolClient } from "pg";
import { sameCourier } from "../couriers/index.ts";
import { loadDeliveryFacts } from "./deliveryFacts.ts";
import { deliveryWays, feeFor, type DeliveryUnavailable } from "./deliveryFee.ts";
import { loadCartDeliveryQuote, wayOf, type DeliveryQuoteRow, type DeliveryWay } from "./deliveryQuoteRows.ts";
import { ensureEstimateRow } from "./estimate.ts";

export interface QuoteDelivery {
  readonly row: DeliveryQuoteRow;
  readonly way: DeliveryWay;
  readonly customerFeeCents: bigint;
  /** Decides what DJL Order keeps from the charge (04 §3). */
  readonly billedTo: CourierBilledTo;
  readonly parts: QuoteDeliveryInput;
}

export interface QuoteDeliveryArgs {
  readonly cartId: string;
  readonly storeId: string;
  readonly optionId: string | undefined;
  readonly provider: CourierProvider | null;
  readonly foodCents: bigint;
  readonly now: Date;
}

/** The public error for a delivery refusal (pickup keeps working in every case). */
export function refuseDelivery(reason: DeliveryUnavailable): never {
  if (reason === "OUT_OF_ZONE") throw new AppError("OUT_OF_ZONE", "This address is outside the restaurant's delivery area");
  if (reason === "NO_COURIERS") throw new AppError("NO_COURIERS", "No couriers are available right now. Pickup still works.");
  throw new AppError("FULFILLMENT_UNAVAILABLE", "This restaurant does not deliver through DJL Order", { reason });
}

export async function deliveryForQuote(tx: PoolClient, a: QuoteDeliveryArgs): Promise<QuoteDelivery> {
  const facts = await loadDeliveryFacts(tx, a.storeId, a.now);
  const ways = await deliveryWays(tx, facts, a.provider);
  if (typeof ways === "string") refuseDelivery(ways);
  if (a.optionId) {
    const row = await loadCartDeliveryQuote(tx, a.cartId, a.optionId);
    // Unknown, another cart's, an ESTIMATE, expired or a way that was switched off: one answer, so ids leak nothing
    // (AGENTS §5 no existence oracle).
    const way = row ? wayOf(row.provider) : null;
    if (!row || row.precision !== "EXACT" || row.expiresAt <= a.now || !(way === "MERCHANT_DRIVERS" ? ways.own : ways.by && sameCourier(row, ways.by))) {
      throw new AppError("DELIVERY_OPTION_EXPIRED", "That delivery option has expired. Check delivery options again.");
    }
    if (row.provider === "MERCHANT") {
      return { row, way: "MERCHANT_DRIVERS", billedTo: "PLATFORM", customerFeeCents: row.customerFeeCents, parts: { kind: "FINAL", providerFeeCents: 0n, restaurantSubsidyCents: 0n, feeRangeCents: null } };
    }
    const fee = feeFor(facts, row.feeCents, a.foodCents);
    return {
      row, way: "PLATFORM_COURIER_API", billedTo: row.billedTo, customerFeeCents: fee.customerFeeCents,
      parts: { kind: "FINAL", billedTo: row.billedTo, providerFeeCents: row.feeCents, restaurantSubsidyCents: fee.restaurantSubsidyCents, feeRangeCents: null },
    };
  }
  const row = await ensureEstimateRow(tx, a.cartId, facts, ways, a.foodCents, a.now);
  if (typeof row === "string") refuseDelivery(row);
  if (row.provider === "MERCHANT") {
    const range = facts.ownDrivers ? [facts.ownDrivers.feeLowCents, facts.ownDrivers.feeHighCents] as const : [row.customerFeeCents, row.customerFeeCents] as const;
    return { row, way: "MERCHANT_DRIVERS", billedTo: "PLATFORM", customerFeeCents: range[1], parts: { kind: "PROVISIONAL", providerFeeCents: 0n, restaurantSubsidyCents: 0n, feeRangeCents: range } };
  }
  const high = feeFor(facts, row.feeCents, a.foodCents);
  const low = feeFor(facts, row.feeLowCents ?? row.feeCents, a.foodCents);
  return {
    row, way: "PLATFORM_COURIER_API", billedTo: row.billedTo, customerFeeCents: high.customerFeeCents,
    parts: { kind: "PROVISIONAL", billedTo: row.billedTo, providerFeeCents: row.feeCents, restaurantSubsidyCents: high.restaurantSubsidyCents, feeRangeCents: [low.customerFeeCents, high.customerFeeCents] },
  };
}
