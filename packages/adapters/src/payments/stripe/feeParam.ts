// Our fee in a Stripe request. "Set application_fee_amount to a positive value less than the charge amount"
// (https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=elements, read 2026-12-24), so no fee means leaving the
// field out: at the session, at a payment with a kept card, and at capture. Left out at capture, Stripe keeps the fee of
// the authorization, so core never lowers one that was sent to nothing (credits/repayStore.ts keeps one cent).
export const feeParam = (cents: number | undefined): { application_fee_amount?: number } => (cents === undefined || cents === 0 ? {} : { application_fee_amount: cents });
