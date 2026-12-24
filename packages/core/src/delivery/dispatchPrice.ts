// Price drift at dispatch (05 §4.3, EC-121, DLV-011/012). The customer paid for one courier fee; the provider quote has
// usually expired by the time the restaurant accepts. Unexpired → create with that quote. Else re-quote: up to $1.00
// more is absorbed by the platform (deliveries.platform_absorbed_cents); more than that → no courier, an exception
// for ops, and never a higher charge to the customer. (A second provider is tried here once one exists, 05 §4.3 step 3.)
// Fails closed (M7 review L-4/M-2): an order with no recorded courier fee, a quote from another provider, or a provider
// whose capability is now off gets no courier call — ops get the exception instead.
import type { CourierProvider, DeliveryAdapter, DeliveryCreateRequest, DeliveryQuoteRequest } from "@maple/adapters";
import { absorbDrift } from "@maple/domain";
import type { PoolClient } from "pg";
import { courierEnabled, loadDeliveryFacts } from "../fulfillment/index.ts";
import { withProviderTimeout } from "./providerTimeout.ts";


export interface DispatchPricing {
  /** What the order paid the provider for (quote body); null means unpriced, which never dispatches. */
  readonly paidProviderFeeCents: bigint | null;
  /** Provider of the order's EXACT delivery quote, and whether the configured provider's capability is on now. */
  readonly quoteProvider: CourierProvider | null;
  readonly providerEnabled: boolean;
  readonly quoteId: string | null;
  readonly quoteExpiresAt: Date | null;
  readonly quoteReq: DeliveryQuoteRequest;
}

export type PriceDecision =
  | { readonly ok: true; readonly quoteId: string | null; readonly absorbedCents: bigint }
  | { readonly ok: false; readonly reason: RefusedPrice };

export type RefusedPrice = "price_drift" | "no_quote" | "unpriced" | "provider_mismatch" | "provider_off";

export async function loadDispatchPricing(tx: PoolClient, orderId: string, req: DeliveryCreateRequest, provider: CourierProvider, now: Date): Promise<DispatchPricing> {
  const { rows } = await tx.query<{ paid: string | null; external_quote_id: string | null; expires_at: Date | null; dq_provider: CourierProvider | null; store_id: string; lat: number; lng: number; province: string; postal_code: string }>(
    `SELECT q.body->'delivery'->>'provider_fee_cents' AS paid, dq.external_quote_id, dq.expires_at, dq.provider AS dq_provider, o.store_id,
       ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng, s.province, s.postal_code
     FROM orders o JOIN quotes q ON q.id = o.quote_id JOIN stores s ON s.id = o.store_id
       LEFT JOIN delivery_quotes dq ON dq.id = q.delivery_quote_id AND dq.precision = 'EXACT'
     WHERE o.id = $1`, [orderId]);
  const r = rows[0];
  const providerEnabled = r ? await courierEnabled(tx, provider, await loadDeliveryFacts(tx, r.store_id, now)) : false;
  return {
    paidProviderFeeCents: r?.paid ? BigInt(r.paid) : null, quoteId: r?.external_quote_id ?? null, quoteExpiresAt: r?.expires_at ?? null,
    quoteProvider: r?.dq_provider ?? null, providerEnabled,
    quoteReq: {
      pickup: { lat: r?.lat ?? req.dropoff.lat, lng: r?.lng ?? req.dropoff.lng, province: r?.province ?? req.pickup.province, postalCode: r?.postal_code ?? req.pickup.postalCode },
      dropoff: { lat: req.dropoff.lat, lng: req.dropoff.lng, province: req.dropoff.province, postalCode: req.dropoff.postalCode },
      pickupReadyAt: req.pickupReadyAt, orderValueCents: req.orderValueCents,
    },
  };
}

export async function priceForDispatch(adapter: DeliveryAdapter, p: DispatchPricing, attempt: number, now: Date): Promise<PriceDecision> {
  if (p.paidProviderFeeCents === null) return { ok: false, reason: "unpriced" };
  if (p.quoteProvider !== adapter.provider) return { ok: false, reason: "provider_mismatch" };
  if (!p.providerEnabled) return { ok: false, reason: "provider_off" };
  if (attempt === 1 && p.quoteId && p.quoteExpiresAt && p.quoteExpiresAt > now) return { ok: true, quoteId: p.quoteId, absorbedCents: 0n };
  let fee: bigint;
  let quoteId: string;
  try {
    const q = await withProviderTimeout(adapter.quote(p.quoteReq));
    fee = BigInt(q.feeCents);
    quoteId = q.externalQuoteId;
  } catch {
    return { ok: false, reason: "no_quote" };
  }
  const drift = absorbDrift(p.paidProviderFeeCents, fee);
  return drift.ok ? { ok: true, quoteId, absorbedCents: drift.absorbedCents } : { ok: false, reason: "price_drift" };
}

