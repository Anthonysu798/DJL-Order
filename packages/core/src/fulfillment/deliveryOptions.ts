// get_fulfillment_options, delivery half (06 §5.7, 05 §3.3, DLV-004/005). Saved address_id (linked user) → EXACT
// option with an id; postal code → ESTIMATE range; nothing → NEEDS_ADDRESS plus the zone's range. Never a street
// address in or out: the output carries fees, ETAs and ids only.
import { AppError, type FulfillmentOptionsOutput } from "@maple/contracts";
import { withActor } from "@maple/db";
import { toJsonCents } from "@maple/domain";
import { customerDbContext, loadCart, loadStore, type CommerceDeps, type CustomerActor } from "../cart/index.ts";
import { decryptPii } from "../pii/index.ts";
import { loadDeliveryFacts } from "./deliveryFacts.ts";
import { cartFoodCents, deliveryWays } from "./deliveryFee.ts";
import type { DeliveryWay } from "./deliveryQuoteRows.ts";
import type { DropoffSnapshot } from "./dropoff.ts";
import { estimateDelivery } from "./estimate.ts";
import { quoteExactOptions, type ExactOption } from "./exactOptions.ts";

type DeliveryView = FulfillmentOptionsOutput["delivery"];
/** 05 §3.3: a courier is not branded with the provider before dispatch; the restaurant's own drivers carry its name. */
const label = (way: DeliveryWay, store: string) => (way === "MERCHANT_DRIVERS" ? `Delivery by ${store}`.slice(0, 80) : "Courier delivery");
const by = (way: DeliveryWay) => (way === "MERCHANT_DRIVERS" ? "RESTAURANT" as const : "COURIER" as const);

export interface DeliveryOptionsInput {
  readonly cartId: string;
  readonly addressId?: string | undefined;
  readonly postalCode?: string | undefined;
}

interface AddressRow {
  line1_enc: Buffer; line2_enc: Buffer | null; dropoff_notes_enc: Buffer | null; city: string; province: string; postal_code: string;
  lat: number; lng: number; geocode_quality: string;
}

/** The signed-in user's own saved address (RLS: own rows only). Others' ids are NOT_FOUND. Unusable → null. */
async function savedDropoff(deps: CommerceDeps, actor: CustomerActor, addressId: string): Promise<DropoffSnapshot | null> {
  if (actor.kind !== "user") throw new AppError("NOT_FOUND", "Address not found");
  const r = await withActor(deps.pool, customerDbContext(actor), async (tx) => (await tx.query<AddressRow>(
    `SELECT line1_enc, line2_enc, dropoff_notes_enc, city, province, postal_code, geocode_quality,
       ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
     FROM addresses WHERE id = $1 AND user_id = $2 AND archived_at IS NULL`, [addressId, actor.userId])).rows[0]);
  if (!r) throw new AppError("NOT_FOUND", "Address not found");
  if (r.geocode_quality === "APPROXIMATE" || r.geocode_quality === "GEOMETRIC_CENTER") return null; // 05 §3.2: confirm on the page
  try {
    const postal = r.postal_code.replace(/\s/g, "");
    return {
      line1: decryptPii(deps.piiKey, r.line1_enc), line2: r.line2_enc ? decryptPii(deps.piiKey, r.line2_enc) : null, city: r.city,
      province: r.province, postal_code: `${postal.slice(0, 3)} ${postal.slice(3)}`, lat: r.lat, lng: r.lng,
      notes: r.dropoff_notes_enc ? decryptPii(deps.piiKey, r.dropoff_notes_enc).slice(0, 280) : null, leave_at_door: false,
    };
  } catch {
    return null; // cannot be opened with the current key: ask for the address on the page instead
  }
}

const cents = (v: bigint) => toJsonCents(v);

async function exactView(deps: CommerceDeps, actor: CustomerActor, cartId: string, options: readonly ExactOption[], now: Date): Promise<DeliveryView> {
  const store = await withActor(deps.pool, customerDbContext(actor), async (tx) => loadStore(tx, { id: (await loadCart(tx, cartId)).storeId }, now, "ANY"));
  return {
    available: true, precision: "EXACT",
    options: options.map((o) => ({
      delivery_option_id: o.row.id, label: label(o.way, store.name), delivered_by: by(o.way), customer_fee_cents: cents(o.customerFeeCents),
      eta_min_range: [...o.etaMinRange] as [number, number], expires_at: o.row.expiresAt.toISOString(),
    })),
  };
}

export async function getDeliveryOptions(deps: CommerceDeps, actor: CustomerActor, input: DeliveryOptionsInput): Promise<DeliveryView> {
  const now = deps.clock.now();
  const courier = deps.fulfillment?.courier ?? null;
  let near: { lat: number; lng: number } | null = null;
  if (input.addressId) {
    const dropoff = await savedDropoff(deps, actor, input.addressId);
    if (dropoff) {
      const r = await quoteExactOptions(deps, actor, input.cartId, dropoff);
      if (!r.ok && !r.unasked) return { available: false, precision: "EXACT", reason_if_unavailable: r.reason };
      if (!r.ok) near = dropoff; // the restaurant's own courier account: a range here, the exact price on the checkout page
      else return exactView(deps, actor, input.cartId, r.options, now);
    }
  }
  const point = near ?? (input.postalCode && deps.fulfillment?.resolvePostal ? await deps.fulfillment.resolvePostal(input.postalCode) : null);
  return withActor(deps.pool, customerDbContext(actor), async (tx): Promise<DeliveryView> => {
    const cart = await loadCart(tx, input.cartId);
    const store = await loadStore(tx, { id: cart.storeId }, now, "ANY");
    const facts = await loadDeliveryFacts(tx, store.id, now);
    const ways = await deliveryWays(tx, facts, courier?.provider ?? null);
    if (typeof ways === "string") return { available: false, precision: "ESTIMATE", reason_if_unavailable: ways };
    const est = await estimateDelivery(tx, facts, ways, await cartFoodCents(tx, cart, store, now), store.prepMinutes + store.busyExtraMinutes, point);
    if (!est.ok) return { available: false, precision: "ESTIMATE", reason_if_unavailable: est.reason };
    const options = est.estimates.map((e) => ({
      label: label(e.way, store.name), delivered_by: by(e.way), customer_fee_range_cents: [cents(e.customerRange[0]), cents(e.customerRange[1])] as [number, number],
      eta_min_range: [...e.etaMinRange] as [number, number],
    }));
    return { available: true, precision: "ESTIMATE", options, ...(point ? {} : { reason_if_unavailable: "NEEDS_ADDRESS" as const }) };
  });
}
