// Provider selection and the restricted-key rule (AGENTS §5 "Secrets": restricted keys only, never live outside prod).
import { describe, expect, it } from "vitest";
import { createPaymentsAdapter } from "./createPaymentsAdapter.ts";
import { MockPaymentsAdapter } from "./mock/MockPaymentsAdapter.ts";
import { StripePaymentsAdapter } from "./stripe/StripePaymentsAdapter.ts";

const stripe = { provider: "stripe", publishableKey: "pk_test_x", webhookSecret: "whsec_a", thinWebhookSecret: "whsec_b" } as const;

describe("createPaymentsAdapter", () => {
  it("returns the mock for provider mock, with a null publishable key", () => {
    const pay = createPaymentsAdapter({ provider: "mock" });
    expect(pay).toBeInstanceOf(MockPaymentsAdapter);
    expect(pay.provider).toBe("mock");
    expect(pay.publishableKey).toBeNull();
  });

  it("returns the Stripe adapter for a restricted test key", () => {
    const pay = createPaymentsAdapter({ ...stripe, apiKey: "rk_test_123" });
    expect(pay).toBeInstanceOf(StripePaymentsAdapter);
    expect(pay.publishableKey).toBe("pk_test_x");
  });

  it("refuses a secret key with a message that names the rule, not the key", () => {
    const secret = "sk_test_SHOULD_NOT_APPEAR";
    let message = "";
    try {
      createPaymentsAdapter({ ...stripe, apiKey: secret });
    } catch (err) {
      message = err instanceof Error ? err.message : "";
    }
    expect(message).toMatch(/restricted key \(rk_…\)/);
    expect(message).not.toContain("SHOULD_NOT_APPEAR");
  });

  it("refuses live restricted keys unless allowLive is true", () => {
    expect(() => createPaymentsAdapter({ ...stripe, apiKey: "rk_live_123" })).toThrow(expect.objectContaining({ kind: "AUTH" }));
    expect(createPaymentsAdapter({ ...stripe, apiKey: "rk_live_123", allowLive: true })).toBeInstanceOf(StripePaymentsAdapter);
    expect(() => createPaymentsAdapter({ ...stripe, apiKey: "rk_weird_123" })).toThrow(expect.objectContaining({ kind: "AUTH" }));
    expect(() => createPaymentsAdapter({ ...stripe, apiKey: "" })).toThrow(expect.objectContaining({ kind: "AUTH" }));
  });
});
