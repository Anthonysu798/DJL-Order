import { expect, it } from "vitest";
import type { CheckoutSessionRequest } from "../types.ts";
import { checkoutSessionParams } from "./checkoutSessionParams.ts";
import { feeParam } from "./feeParam.ts";
import { mapPaymentIntent } from "./mapObjects.ts";

const REQUEST: CheckoutSessionRequest = {
  accountId: "acct_1", checkoutId: "c", quoteId: "q", storeId: "s", lines: [{ name: "Hot Pot", unitAmountCents: 2438, quantity: 1 }], totalCents: 2438,
  applicationFeeCents: 0, statementDescriptorSuffix: null, customerEmail: null, returnUrl: "https://x.test/c", expiresAt: new Date(1_900_000_000_000), env: "ci",
};

it("M11 §4.3: no fee is left out of the request, because Stripe asks for a positive one", () => {
  expect([feeParam(0), feeParam(undefined), feeParam(1)]).toEqual([{}, {}, { application_fee_amount: 1 }]);
  expect(checkoutSessionParams(REQUEST).payment_intent_data).not.toHaveProperty("application_fee_amount");
  expect(checkoutSessionParams({ ...REQUEST, applicationFeeCents: 113 }).payment_intent_data).toMatchObject({ application_fee_amount: 113 });
});

it("M11 §4.4: a card can be compared, a phone's wallet can't", () => {
  const intent = (card: object) => ({
    id: "pi_1", status: "requires_capture", amount: 100, amount_capturable: 100, amount_received: 0, currency: "cad", metadata: {}, last_payment_error: null,
    latest_charge: { id: "ch_1", payment_method_details: { card: { brand: "visa", last4: "4242", fingerprint: "fp", ...card } } },
  }) as unknown as Parameters<typeof mapPaymentIntent>[0];
  expect(mapPaymentIntent(intent({}), "acct_1").cardFingerprint).toBe("fp");
  expect(mapPaymentIntent(intent({ wallet: { type: "apple_pay" } }), "acct_1")).not.toHaveProperty("cardFingerprint");
});
