// Payouts of a connected account (specs/04 §11). Read-only, with the restaurant's account header; we never create or change
// one. The object also names the bank account (`destination`), which is left behind here on purpose.
// Docs (fetched 2026-12-24): https://docs.stripe.com/api/payouts/retrieve.md · https://docs.stripe.com/api/payouts/object.md
//   (status values; "some payouts that fail might initially show as paid") · https://docs.stripe.com/connect/payouts-connected-accounts.md
//   (v1 events payout.created, updated, paid, failed also for Accounts v2)
import { PaymentsProviderError, type PayoutState, type PayoutStatus } from "../types.ts";
import { callStripe } from "./mapErrors.ts";
import type { StripeClientLike } from "./stripeClient.ts";

const STATUSES: ReadonlySet<string> = new Set<PayoutStatus>(["pending", "in_transit", "paid", "failed", "canceled"]);

export async function retrievePayout(client: StripeClientLike, payoutId: string, accountId: string): Promise<PayoutState> {
  const p = await callStripe("payouts.retrieve", () => client.payouts.retrieve(payoutId, {}, { stripeAccount: accountId }));
  if (!STATUSES.has(p.status)) throw new PaymentsProviderError("INVALID_STATE", "Stripe payout has a status we don't know");
  return {
    id: p.id, amountCents: p.amount, currency: p.currency.toLowerCase(), status: p.status as PayoutStatus,
    arrivalOn: p.arrival_date ? new Date(p.arrival_date * 1000).toISOString().slice(0, 10) : null, // Stripe gives the day as UTC midnight
    failureCode: p.failure_code, livemode: p.livemode, createdAt: new Date(p.created * 1000),
  };
}
