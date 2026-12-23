// Platform application fees for the daily finance reconciliation (specs/04 §11). Read-only, platform-level (no
// stripeAccount header): GET /v1/application_fees with created[gte]/created[lt] and expand[]=data.charge so each fee
// carries the PaymentIntent of the connected account's charge.
// Docs: https://docs.stripe.com/api/application_fees/list.md · SDK 23.3.0 types (ApplicationFeeListParams).
// TODO(H4): confirm in the sandbox that expanding a direct charge's `charge` from the platform returns payment_intent;
// when it does not, paymentIntentId is null and the item is reported for a human to match (never auto-resolved).
import type { ApplicationFeeRecord } from "../types.ts";
import { callStripe } from "./mapErrors.ts";
import type { StripeApplicationFeeLike, StripeClientLike } from "./stripeClient.ts";

const MAX_PAGES = 50; // 5,000 fees a day; the job reports a truncation rather than looping forever

function paymentIntentOf(fee: StripeApplicationFeeLike): string | null {
  if (typeof fee.charge === "string") return null;
  const pi = fee.charge.payment_intent;
  if (!pi) return null;
  return typeof pi === "string" ? pi : pi.id;
}

export function mapApplicationFee(fee: StripeApplicationFeeLike): ApplicationFeeRecord {
  return {
    feeId: fee.id, accountId: typeof fee.account === "string" ? fee.account : fee.account.id, paymentIntentId: paymentIntentOf(fee),
    amountCents: fee.amount, refundedCents: fee.amount_refunded, createdAt: new Date(fee.created * 1000), livemode: fee.livemode,
  };
}

export async function listApplicationFees(client: StripeClientLike, range: { readonly from: Date; readonly to: Date }): Promise<readonly ApplicationFeeRecord[]> {
  const created = { gte: Math.floor(range.from.getTime() / 1000), lt: Math.floor(range.to.getTime() / 1000) };
  const out: ApplicationFeeRecord[] = [];
  let startingAfter: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = { created, limit: 100, expand: ["data.charge"], ...(startingAfter ? { starting_after: startingAfter } : {}) };
    const list = await callStripe("applicationFees.list", () => client.applicationFees.list(params));
    out.push(...list.data.map(mapApplicationFee));
    const last = list.data.at(-1);
    if (!list.has_more || last === undefined) return out;
    startingAfter = last.id;
  }
  throw new Error("application fee listing exceeded the page limit");
}
