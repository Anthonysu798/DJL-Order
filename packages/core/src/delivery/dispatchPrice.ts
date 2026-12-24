// Price drift at dispatch (05 §4.3, EC-121, DLV-011/012). The customer paid for one courier fee; the provider quote has
// usually expired by the time the restaurant accepts. Unexpired → create with that quote. Else re-quote: up to $1.00
// more is booked. On DJL Order's account it absorbs the difference (deliveries.platform_absorbed_cents); on the restaurant's
// own account the restaurant pays it (restaurant_extra_cents, M11 §4.6). More than that → no courier and never a higher
// charge to the customer: staff get the exception, and a restaurant that pays itself is asked on the board.
// Fails closed (M7 review L-4/M-2): an order with no recorded courier fee, a quote from another provider, or a provider
// whose capability is now off gets no courier call.
import type { CourierProvider, DeliveryAdapter, DeliveryCreateRequest, DeliveryQuoteRequest } from "@maple/adapters";
import { absorbDrift, type CourierBilledTo } from "@maple/domain";
import type { PoolClient } from "pg";
import { courierEnabled, loadDeliveryFacts } from "../fulfillment/index.ts";
import { withProviderTimeout } from "./providerTimeout.ts";

/** What the order was priced with: who the courier bills, and the quote it paid. */
export interface OrderCourier {
  readonly billedTo: CourierBilledTo;
  readonly accountId: string | null;
  /** What the order paid the provider for (quote body); null means unpriced, which never dispatches. */
  readonly paidProviderFeeCents: bigint | null;
  readonly quoteProvider: CourierProvider | null;
  readonly quoteId: string | null;
  readonly quoteExpiresAt: Date | null;
}

export interface DispatchPricing extends OrderCourier {
  /** The account to book on now. It differs from `accountId` when that one was disconnected and another connected. */
  readonly bookOn: string | null;
  /** Whether the provider's capability is on now. */
  readonly providerEnabled: boolean;
  readonly quoteReq: DeliveryQuoteRequest;
  /** A rise the restaurant agreed to on the board. */
  readonly agreedCents: bigint;
}

export type PriceDecision =
  | { readonly ok: true; readonly quoteId: string | null; readonly absorbedCents: bigint }
  | { readonly ok: false; readonly reason: RefusedPrice; readonly riseCents?: bigint; readonly error?: unknown };

export type RefusedPrice = "price_drift" | "no_quote" | "unpriced" | "provider_mismatch" | "provider_off" | "account_off";

export async function loadOrderCourier(tx: PoolClient, orderId: string): Promise<OrderCourier> {
  const { rows } = await tx.query<{ paid: string | null; billed_to: CourierBilledTo; account_id: string | null; external_quote_id: string | null; expires_at: Date | null; provider: CourierProvider | null }>(
    `SELECT q.body->'delivery'->>'provider_fee_cents' AS paid, COALESCE(q.body->'delivery'->>'billed_to', 'PLATFORM') AS billed_to, dq.courier_account_id AS account_id,
       dq.external_quote_id, dq.expires_at, dq.provider
     FROM orders o JOIN quotes q ON q.id = o.quote_id LEFT JOIN delivery_quotes dq ON dq.id = q.delivery_quote_id AND dq.precision = 'EXACT'
     WHERE o.id = $1`, [orderId]);
  const r = rows[0];
  return {
    billedTo: r?.billed_to ?? "PLATFORM", accountId: r?.account_id ?? null, paidProviderFeeCents: r?.paid ? BigInt(r.paid) : null,
    quoteProvider: r?.provider ?? null, quoteId: r?.external_quote_id ?? null, quoteExpiresAt: r?.expires_at ?? null,
  };
}

export interface PricingInput { readonly storeId: string; readonly req: DeliveryCreateRequest; readonly provider: CourierProvider; readonly bookOn: string | null; readonly agreedCents: bigint; readonly now: Date }

/** The re-quote asks with exactly the addresses the booking will carry. */
export async function loadDispatchPricing(tx: PoolClient, order: OrderCourier, i: PricingInput): Promise<DispatchPricing> {
  const { pickup, dropoff } = i.req;
  return {
    ...order, bookOn: i.bookOn, agreedCents: i.agreedCents,
    providerEnabled: await courierEnabled(tx, i.provider, await loadDeliveryFacts(tx, i.storeId, i.now)),
    quoteReq: {
      pickup: { lat: pickup.lat ?? dropoff.lat, lng: pickup.lng ?? dropoff.lng, province: pickup.province, postalCode: pickup.postalCode, addressLine1: pickup.addressLine1, city: pickup.city },
      dropoff: { lat: dropoff.lat, lng: dropoff.lng, province: dropoff.province, postalCode: dropoff.postalCode, line1: dropoff.line1, line2: dropoff.line2, city: dropoff.city },
      pickupReadyAt: i.req.pickupReadyAt, orderValueCents: i.req.orderValueCents,
    },
  };
}

export async function priceForDispatch(adapter: DeliveryAdapter, p: DispatchPricing, attempt: number, now: Date): Promise<PriceDecision> {
  if (p.paidProviderFeeCents === null) return { ok: false, reason: "unpriced" };
  const quoted = p.quoteProvider === adapter.provider && p.accountId === p.bookOn;
  // DJL Order's account: only the company that was priced. The restaurant's: another account of its own is asked for a price.
  if (!quoted && p.billedTo !== "RESTAURANT") return { ok: false, reason: "provider_mismatch" };
  if (!p.providerEnabled) return { ok: false, reason: "provider_off" };
  if (quoted && attempt === 1 && p.quoteId && p.quoteExpiresAt && p.quoteExpiresAt > now) return { ok: true, quoteId: p.quoteId, absorbedCents: 0n };
  let fee: bigint;
  let quoteId: string;
  try {
    const q = await withProviderTimeout(adapter.quote(p.quoteReq));
    fee = BigInt(q.feeCents);
    quoteId = q.externalQuoteId;
  } catch (error) {
    return { ok: false, reason: "no_quote", error };
  }
  const drift = absorbDrift(p.paidProviderFeeCents, fee, p.agreedCents);
  return drift.ok ? { ok: true, quoteId, absorbedCents: drift.absorbedCents } : { ok: false, reason: "price_drift", riseCents: drift.riseCents };
}
