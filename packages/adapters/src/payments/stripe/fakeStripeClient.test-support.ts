// Test double for StripeClientLike: every method is a vi.fn returning canned Stripe-shaped objects, so adapter tests
// assert the exact params and request options without any network.
import { vi } from "vitest";
import type { StripeClientLike, StripePaymentIntentLike, StripePaymentMethodLike, StripeSessionLike, StripeSetupIntentLike, StripeV2AccountLike } from "./stripeClient.ts";

export const SESSION: StripeSessionLike = {
  id: "cs_test_1", client_secret: "cs_test_1_secret_abc", expires_at: 1_798_000_000, livemode: false, status: "open", payment_intent: null,
  metadata: { checkout_id: "chk_1", quote_id: "qte_1" },
};

export const PI: StripePaymentIntentLike = {
  id: "pi_test_1", status: "requires_capture", amount: 1514, amount_capturable: 1514, amount_received: 0, currency: "cad",
  metadata: { checkout_id: "chk_1" }, latest_charge: { id: "ch_test_1", application_fee: null }, last_payment_error: null,
};

export const PM: StripePaymentMethodLike = {
  id: "pm_test_1", customer: "cus_test_1", card: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2030, fingerprint: "fp_1" },
};
export const SETUP: StripeSetupIntentLike = {
  id: "seti_test_1", client_secret: "seti_test_1_secret_abc", status: "requires_payment_method", livemode: false, created: 1_798_000_000, customer: "cus_test_1", payment_method: null,
};

export const ACCOUNT: StripeV2AccountLike = {
  id: "acct_test_1",
  configuration: { merchant: { capabilities: { card_payments: { status: "active" } } } },
  requirements: { entries: [] },
};

export function fakeStripeClient() {
  const client = {
    checkout: {
      sessions: {
        create: vi.fn<StripeClientLike["checkout"]["sessions"]["create"]>(async () => SESSION),
        retrieve: vi.fn<StripeClientLike["checkout"]["sessions"]["retrieve"]>(async () => SESSION),
        expire: vi.fn<StripeClientLike["checkout"]["sessions"]["expire"]>(async () => ({ ...SESSION, status: "expired" })),
      },
    },
    paymentIntents: {
      create: vi.fn<StripeClientLike["paymentIntents"]["create"]>(async () => PI),
      retrieve: vi.fn<StripeClientLike["paymentIntents"]["retrieve"]>(async () => PI),
      capture: vi.fn<StripeClientLike["paymentIntents"]["capture"]>(async () => ({ ...PI, status: "succeeded", amount_capturable: 0, amount_received: 1514 })),
      cancel: vi.fn<StripeClientLike["paymentIntents"]["cancel"]>(async () => ({ ...PI, status: "canceled", amount_capturable: 0 })),
    },
    customers: {
      create: vi.fn<StripeClientLike["customers"]["create"]>(async () => ({ id: "cus_test_1", livemode: false })),
      del: vi.fn<StripeClientLike["customers"]["del"]>(async () => ({ id: "cus_test_1" })),
    },
    setupIntents: {
      create: vi.fn<StripeClientLike["setupIntents"]["create"]>(async () => ({ ...SETUP, status: "succeeded", payment_method: PM })),
    },
    paymentMethods: {
      create: vi.fn<StripeClientLike["paymentMethods"]["create"]>(async () => ({ ...PM, id: "pm_copy_1", customer: null })),
      retrieve: vi.fn<StripeClientLike["paymentMethods"]["retrieve"]>(async () => PM),
      list: vi.fn<StripeClientLike["paymentMethods"]["list"]>(async () => ({ data: [{ id: "pm_test_1", created: 1_798_000_000 }] })),
      detach: vi.fn<StripeClientLike["paymentMethods"]["detach"]>(async () => ({ ...PM, customer: null })),
    },
    refunds: {
      create: vi.fn<StripeClientLike["refunds"]["create"]>(async () => ({ id: "re_test_1", status: "succeeded", amount: 500, metadata: { refund_id: "rfd_1" } })),
      list: vi.fn<StripeClientLike["refunds"]["list"]>(async () => ({ data: [], has_more: false })),
    },
    disputes: {
      retrieve: vi.fn<StripeClientLike["disputes"]["retrieve"]>(async () => ({
        id: "dp_test_1", payment_intent: "pi_test_1", amount: 1514, reason: "fraudulent", status: "needs_response", evidence_details: { due_by: 1_767_000_000 },
      })),
    },
    payouts: {
      retrieve: vi.fn<StripeClientLike["payouts"]["retrieve"]>(async () => ({
        id: "po_test_1", amount: 48_210, currency: "cad", status: "in_transit", arrival_date: 1_798_070_400, failure_code: null, livemode: false, created: 1_797_900_000, destination: "ba_never_read",
      })),
    },
    applicationFees: {
      createRefund: vi.fn<StripeClientLike["applicationFees"]["createRefund"]>(async () => ({ id: "fr_test_1" })),
      list: vi.fn<StripeClientLike["applicationFees"]["list"]>(async () => ({ data: [], has_more: false })),
    },
    accountSessions: { create: vi.fn<StripeClientLike["accountSessions"]["create"]>(async () => ({ client_secret: "accs_secret_test" })) },
    paymentMethodDomains: { create: vi.fn<StripeClientLike["paymentMethodDomains"]["create"]>(async () => ({ apple_pay: { status: "active" } })) },
    v2: {
      core: {
        accounts: {
          create: vi.fn<StripeClientLike["v2"]["core"]["accounts"]["create"]>(async () => ACCOUNT),
          retrieve: vi.fn<StripeClientLike["v2"]["core"]["accounts"]["retrieve"]>(async () => ACCOUNT),
        },
      },
    },
    webhooks: { constructEvent: vi.fn<StripeClientLike["webhooks"]["constructEvent"]>() },
    parseEventNotification: vi.fn<StripeClientLike["parseEventNotification"]>(),
  } satisfies StripeClientLike;
  return client;
}
