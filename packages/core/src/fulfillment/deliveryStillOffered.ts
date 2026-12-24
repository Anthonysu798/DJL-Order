// Re-checked at /pay for a FINAL delivery quote (EC-128, DLV-019; M7 review M-2). A quote lives up to 15 min: if ops or
// the circuit breaker switched the provider off, the last driver was taken off the list, the zone shrank, or the configured provider changed since, the
// customer must not pay for an order nobody will carry. Same refusals as quoting; pickup keeps working.
import type { CourierProvider } from "@maple/adapters";
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import { sameCourier } from "../couriers/index.ts";
import { loadDeliveryFacts, zoneCheck } from "./deliveryFacts.ts";
import { deliveryWays } from "./deliveryFee.ts";
import { refuseDelivery } from "./deliveryForQuote.ts";
import { loadCartDeliveryQuote } from "./deliveryQuoteRows.ts";
import { openDropoff } from "./dropoff.ts";

export interface StillOfferedArgs {
  readonly quoteId: string;
  readonly cartId: string;
  readonly storeId: string;
  readonly deliveryQuoteId: string | null;
  readonly provider: CourierProvider | null;
  readonly piiKey: Uint8Array;
  readonly now: Date;
}

export async function assertDeliveryStillOffered(tx: PoolClient, a: StillOfferedArgs): Promise<void> {
  const facts = await loadDeliveryFacts(tx, a.storeId, a.now);
  const ways = await deliveryWays(tx, facts, a.provider);
  if (typeof ways === "string") refuseDelivery(ways);
  const row = a.deliveryQuoteId ? await loadCartDeliveryQuote(tx, a.cartId, a.deliveryQuoteId) : null;
  const own = row?.provider === "MERCHANT";
  if (!row || row.precision !== "EXACT" || (own ? !ways.own : !ways.by || !sameCourier(row, ways.by))) {
    throw new AppError("DELIVERY_OPTION_EXPIRED", "That delivery option has expired. Refresh the price.");
  }
  const { rows } = await tx.query<{ sealed: Buffer | null }>("SELECT address_snapshot_enc AS sealed FROM quotes WHERE id = $1", [a.quoteId]);
  const sealed = rows[0]?.sealed ?? null;
  if (!sealed) throw new AppError("ADDRESS_REQUIRED", "Add the delivery address first");
  const dropoff = openDropoff(a.piiKey, sealed);
  const zone = await zoneCheck(tx, a.storeId, dropoff);
  if (dropoff.province !== facts.province || !(own ? zone.own : zone.courier)) refuseDelivery("OUT_OF_ZONE");
}
