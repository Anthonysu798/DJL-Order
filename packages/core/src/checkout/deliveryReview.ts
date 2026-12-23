// The delivery block of the checkout review (03 §5.2 step 3): whether the page still needs the address, and a short
// summary of the one confirmed (unit · postal code, city — never the street line in a GET body).
import type { CheckoutDeliveryView } from "@maple/contracts";
import { MINUTE_MS, quoteKind } from "@maple/domain";
import type { PoolClient } from "pg";
import { dropoffSummary, openDropoff } from "../fulfillment/index.ts";
import type { QuoteRecord } from "../quote/index.ts";

export async function deliveryReview(tx: PoolClient, quote: QuoteRecord, piiKey: Uint8Array | null, now: Date): Promise<CheckoutDeliveryView | null> {
  if (quote.body.fulfillment !== "DELIVERY") return null;
  const final = quoteKind(quote.body) === "FINAL";
  const { rows } = await tx.query<{ sealed: Buffer | null; dropoff_eta: Date | null }>(
    `SELECT q.address_snapshot_enc AS sealed, d.dropoff_eta FROM quotes q LEFT JOIN delivery_quotes d ON d.id = q.delivery_quote_id WHERE q.id = $1`,
    [quote.id]);
  const row = rows[0];
  const dropoff = final && row?.sealed && piiKey ? openDropoff(piiKey, row.sealed) : null;
  const m = row?.dropoff_eta ? Math.max(1, Math.round((row.dropoff_eta.getTime() - now.getTime()) / MINUTE_MS)) : null;
  return {
    needs_address: !final,
    summary: dropoff ? dropoffSummary(dropoff) : null,
    leave_at_door: dropoff?.leave_at_door ?? false,
    eta_min_range: m === null ? null : [m, m + 10],
  };
}
