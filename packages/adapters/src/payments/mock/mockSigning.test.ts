// Mock webhook signing: Stripe header scheme, 300 s tolerance, constant-time compare (04 §5 step 1, AGENTS §5).
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { CheckoutSessionRequest } from "../types.ts";
import { MockPaymentsAdapter, MOCK_WEBHOOK_SECRET } from "./MockPaymentsAdapter.ts";
import { signMockPayload, verifyMockSignature } from "./mockSigning.ts";

const NOW = new Date("2026-12-21T18:00:00Z");
const ACCT = "acct_mock_seed_1";
const req: CheckoutSessionRequest = {
  accountId: ACCT, checkoutId: "chk_1", quoteId: "qte_1", storeId: "str_1", lines: [{ name: "Tea", unitAmountCents: 1000, quantity: 1 }],
  totalCents: 1000, applicationFeeCents: 100, statementDescriptorSuffix: null, customerEmail: null, returnUrl: "https://maple.test/c",
  expiresAt: new Date(NOW.getTime() + 30 * 60_000), env: "ci",
};

async function signedCompleted(pay: MockPaymentsAdapter) {
  const s = await pay.createCheckoutSession(req, "cs:1");
  const [completed] = pay.simulateConfirm(s.clientSecret, "authorize");
  if (!completed) throw new Error("no event");
  return { session: s, signed: pay.signEvent(completed), event: completed };
}

describe("mock webhook signing", () => {
  it("round-trips a snapshot event into a VerifiedPaymentEvent", async () => {
    const pay = new MockPaymentsAdapter({ clock: () => NOW });
    const { session, signed, event } = await signedCompleted(pay);
    expect(signed.signatureHeader).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(pay.verifyWebhook(signed.rawBody, signed.signatureHeader)).toEqual({
      id: event.id, type: "checkout.session.completed", account: ACCT, objectId: session.id, objectType: "checkout.session", livemode: false, createdAt: NOW,
    });
  });

  it("round-trips a thin account event", () => {
    const pay = new MockPaymentsAdapter({ clock: () => NOW });
    const thin = pay.simulateAccountRestricted(ACCT);
    const signed = pay.signThinEvent(thin);
    expect(pay.verifyThinEvent(signed.rawBody, signed.signatureHeader)).toEqual({
      id: thin.id, type: "v2.core.account[configuration.merchant].capability_status_updated", relatedObjectId: ACCT, livemode: false, createdAt: NOW,
    });
    expect(() => pay.verifyWebhook(signed.rawBody, signed.signatureHeader)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
  });

  it("rejects a tampered body", async () => {
    const pay = new MockPaymentsAdapter({ clock: () => NOW });
    const { signed } = await signedCompleted(pay);
    const tampered = signed.rawBody.replace(ACCT, "acct_mock_attacker");
    expect(() => pay.verifyWebhook(tampered, signed.signatureHeader)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
  });

  it("rejects a timestamp more than 300 s old or ahead, accepts one at the edge", async () => {
    let now = NOW;
    const pay = new MockPaymentsAdapter({ clock: () => now });
    const { signed } = await signedCompleted(pay);
    now = new Date(NOW.getTime() + 300_000);
    expect(() => pay.verifyWebhook(signed.rawBody, signed.signatureHeader)).not.toThrow();
    now = new Date(NOW.getTime() + 301_000);
    expect(() => pay.verifyWebhook(signed.rawBody, signed.signatureHeader)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
    now = new Date(NOW.getTime() - 301_000);
    expect(() => pay.verifyWebhook(signed.rawBody, signed.signatureHeader)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
  });

  it("rejects a signature made with another secret, a malformed header and an empty secret", async () => {
    const pay = new MockPaymentsAdapter({ clock: () => NOW });
    const { signed } = await signedCompleted(pay);
    const other = signMockPayload("whsec_other", signed.rawBody, NOW);
    expect(() => pay.verifyWebhook(signed.rawBody, other.signatureHeader)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
    expect(() => pay.verifyWebhook(signed.rawBody, "garbage")).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
    expect(() => verifyMockSignature("", signed.rawBody, signed.signatureHeader, NOW)).toThrow(expect.objectContaining({ kind: "SIGNATURE" }));
  });

  it("accepts extra header entries and any matching v1 (Stripe rolls secrets with several v1 values)", async () => {
    const pay = new MockPaymentsAdapter({ clock: () => NOW });
    const { signed } = await signedCompleted(pay);
    const [t, v1] = signed.signatureHeader.split(",");
    const header = `${t},v1=${"0".repeat(64)},${v1},v0=abc,destination=we_123`;
    expect(() => pay.verifyWebhook(signed.rawBody, header)).not.toThrow();
  });

  it("is the same scheme Stripe's SDK verifies (constructEvent accepts a mock-signed body)", () => {
    const now = new Date();
    const signed = signMockPayload(MOCK_WEBHOOK_SECRET, JSON.stringify({ id: "evt_mock_1", object: "event", type: "ping", data: { object: { id: "x", object: "y" } } }), now);
    const event = Stripe.webhooks.constructEvent(signed.rawBody, signed.signatureHeader, MOCK_WEBHOOK_SECRET, 300);
    expect(event.id).toBe("evt_mock_1");
  });
});
