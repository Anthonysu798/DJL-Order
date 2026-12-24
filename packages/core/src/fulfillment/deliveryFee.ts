// Shared fee and gating rules for every delivery surface (options, quote, checkout address).
import type { CourierProvider } from "@maple/adapters";
import { taxRulesAt, customerDeliveryFee, priceCart, quoteLines, type DeliveryFee, type Province } from "@maple/domain";
import type { PoolClient } from "pg";
import { loadCartMenu, mappingDomainErrors, type CartRecord, type StoreFacts } from "../cart/index.ts";
import { chooseCourier, type CourierChoice } from "../couriers/index.ts";
import { ownDriversEnabled, type DeliveryFacts } from "./deliveryFacts.ts";

export type DeliveryUnavailable = "OUT_OF_ZONE" | "NO_COURIERS" | "STORE_PICKUP_ONLY" | "NOT_AVAILABLE_YET";

export interface DeliveryWays {
  readonly courier: boolean; readonly own: boolean;
  /** Whose courier account carries and pays (M11 §4.6); null without a courier. */
  readonly by: CourierChoice | null;
}

/** Who can deliver for this store right now, or the first reason nobody can. `provider` is DJL Order's own courier: used only
 *  when the restaurant has no account of its own. */
export async function deliveryWays(tx: PoolClient, facts: DeliveryFacts, provider: CourierProvider | null): Promise<DeliveryWays | DeliveryUnavailable> {
  if (!facts.acceptsDelivery || (!facts.hasCourierZone && !facts.ownDrivers)) return "STORE_PICKUP_ONLY";
  const by = facts.hasCourierZone ? await chooseCourier(tx, facts.storeId, { province: facts.province, city: facts.city }, provider) : null; // EC-128, EC-260
  const courier = by !== null;
  const switchedOn = facts.ownDrivers !== null && await ownDriversEnabled(tx, facts);
  const own = switchedOn && facts.hasDriver;
  if (courier || own) return { courier, own, by };
  return facts.hasCourierZone || switchedOn ? "NO_COURIERS" : "NOT_AVAILABLE_YET";
}

/** Food after discount, priced by the domain (never summed here): the base for the free-delivery threshold and order value. */
export async function cartFoodCents(tx: PoolClient, cart: CartRecord, store: StoreFacts, now: Date): Promise<bigint> {
  if (cart.draft.lines.length === 0) return 0n; // "do they deliver to me?" is asked before choosing a dish; a quote still needs one
  const { menu } = await loadCartMenu(tx, store, now);
  return mappingDomainErrors(async () => {
    const priced = priceCart({
      lines: quoteLines(menu, cart.draft.lines).priced, feePolicy: { payer: "MERCHANT", amountCents: 0n }, taxRules: taxRulesAt(now),
      province: store.province as Province, fulfillment: "PICKUP",
    });
    return priced.subtotalCents - priced.discountCents;
  });
}

/** 05 §3.4 with this store's settings. Courier deliveries only: an own-driver zone's fee is what the customer pays. */
export function feeFor(facts: DeliveryFacts, providerFeeCents: bigint, foodCents: bigint): DeliveryFee {
  return customerDeliveryFee({
    providerFeeCents, subsidyCapCents: facts.subsidyCents, freeThresholdCents: facts.freeThresholdCents, foodAfterDiscountCents: foodCents,
  });
}
