// Builds checkout.sessions.create params for a direct charge on the connected account (04 §4, ADR-007).
// Docs (fetched 2026-12-20):
//   https://docs.stripe.com/api/checkout/sessions/create.md   (ui_mode 'elements', return_url, integration_identifier,
//                                                               expires_at 30 min – 24 h, payment_intent_data)
//   https://docs.stripe.com/payments/place-a-hold-on-a-payment-method.md  (capture_method 'manual' with ui_mode elements)
//   https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=elements  (Stripe-Account header, application fee)
// NEVER pass payment_method_types: payment methods are dynamic, managed in the Dashboard (04 §4).
// 04 §4 also lists phone_number_collection; the port (CheckoutSessionRequest) has no input for it, so it is not sent
// (Stripe default: not collected).
import type Stripe from "stripe";
import type { CheckoutSessionRequest } from "../types.ts";
import { feeParam } from "./feeParam.ts";

/**
 * Groups our sessions in Stripe's analytics: "maple_checkout_" + 8 letters, drawn at random once and fixed here. It must
 * not change per call: a retry with the same idempotency key must send identical parameters, or Stripe refuses the
 * replay and the payment start fails (CHK-003, security review M1).
 */
export const INTEGRATION_IDENTIFIER = "maple_checkout_qhvtrnkd";

export function checkoutSessionParams(req: CheckoutSessionRequest): Stripe.Checkout.SessionCreateParams {
  const paymentIntentData: Stripe.Checkout.SessionCreateParams.PaymentIntentData = {
    capture_method: "manual", // ADR-007: authorize now, capture when the restaurant accepts
    ...feeParam(req.applicationFeeCents),
    ...(req.statementDescriptorSuffix !== null ? { statement_descriptor_suffix: req.statementDescriptorSuffix } : {}),
    metadata: { checkout_id: req.checkoutId, quote_id: req.quoteId, store_id: req.storeId, env: req.env },
  };
  return {
    mode: "payment",
    ui_mode: "elements",
    currency: "cad",
    line_items: req.lines.map((line) => ({
      quantity: line.quantity,
      price_data: { currency: "cad", unit_amount: line.unitAmountCents, product_data: { name: line.name } },
    })),
    payment_intent_data: paymentIntentData,
    ...(req.customerEmail !== null ? { customer_email: req.customerEmail } : {}),
    expires_at: Math.floor(req.expiresAt.getTime() / 1000),
    return_url: req.returnUrl,
    metadata: { checkout_id: req.checkoutId, quote_id: req.quoteId },
    payment_method_options: { card: { request_three_d_secure: "automatic" } },
    integration_identifier: INTEGRATION_IDENTIFIER,
  };
}
