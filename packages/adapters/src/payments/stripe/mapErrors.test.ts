// Stripe error → port kind (AGENTS §5: unknown outcome is reconciled, never blind-retried). Messages carry no PII.
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { PaymentsProviderError } from "../types.ts";
import { callStripe, mapStripeError } from "./mapErrors.ts";

const E = Stripe.errors;

describe("mapStripeError", () => {
  it.each([
    ["connection error / timeout", new E.StripeConnectionError({ message: "Request aborted due to timeout being reached (10000ms)" }), "UNKNOWN_OUTCOME", null],
    ["API error 500", new E.StripeAPIError({ statusCode: 500, message: "boom" }), "UNKNOWN_OUTCOME", null],
    ["API error 503", new E.StripeAPIError({ statusCode: 503 }), "UNKNOWN_OUTCOME", null],
    ["card declined", new E.StripeCardError({ statusCode: 402, code: "card_declined", decline_code: "insufficient_funds" }), "DECLINED", "insufficient_funds"],
    ["authentication", new E.StripeAuthenticationError({ statusCode: 401 }), "AUTH", null],
    ["permission (restricted key lacks scope)", new E.StripePermissionError({ statusCode: 403 }), "AUTH", null],
    ["rate limit", new E.StripeRateLimitError({ statusCode: 429, code: "rate_limit" }), "RATE_LIMITED", "rate_limit"],
    ["resource_missing", new E.StripeInvalidRequestError({ statusCode: 404, code: "resource_missing" }), "NOT_FOUND", "resource_missing"],
    ["PI unexpected state", new E.StripeInvalidRequestError({ statusCode: 400, code: "payment_intent_unexpected_state" }), "INVALID_STATE", "payment_intent_unexpected_state"],
    ["already refunded", new E.StripeInvalidRequestError({ statusCode: 400, code: "charge_already_refunded" }), "INVALID_STATE", "charge_already_refunded"],
    ["checkout session state", new E.StripeInvalidRequestError({ statusCode: 400, code: "checkout_session_not_expirable" }), "INVALID_STATE", "checkout_session_not_expirable"],
    ["other invalid request", new E.StripeInvalidRequestError({ statusCode: 400, code: "parameter_unknown" }), "INVALID_REQUEST", "parameter_unknown"],
    ["idempotency mismatch", new E.StripeIdempotencyError({ statusCode: 400, type: "idempotency_error" }), "UNKNOWN_OUTCOME", "idempotency_error"],
    ["v2 409 conflict", new E.AlreadyCanceledError({ statusCode: 409, code: "already_canceled" }), "INVALID_REQUEST", "already_canceled"],
    ["v2 not_found", new E.StripeInvalidRequestError({ statusCode: 404, code: "not_found" }), "NOT_FOUND", "not_found"],
    ["signature", new E.StripeSignatureVerificationError("h", "p", {}), "SIGNATURE", null],
  ])("%s", (_name, err, kind, code) => {
    const mapped = mapStripeError(err, "op");
    expect(mapped).toBeInstanceOf(PaymentsProviderError);
    expect(mapped.kind).toBe(kind);
    expect(mapped.providerCode).toBe(code);
  });

  it("a non-Stripe error thrown during a call is UNKNOWN_OUTCOME (it may have reached Stripe)", () => {
    expect(mapStripeError(new TypeError("socket hang up"), "paymentIntents.capture").kind).toBe("UNKNOWN_OUTCOME");
  });

  it("never copies Stripe's message (it can echo request values such as an email)", () => {
    const mapped = mapStripeError(new E.StripeInvalidRequestError({ statusCode: 400, code: "email_invalid", message: "Invalid email: guest@example.test" }), "checkout.sessions.create");
    expect(mapped.message).not.toContain("guest@example.test");
    expect(mapped.message).toBe("Stripe checkout.sessions.create failed (INVALID_REQUEST, HTTP 400, email_invalid)");
  });

  it("drops codes that are not plain identifiers", () => {
    expect(mapStripeError(new E.StripeInvalidRequestError({ statusCode: 400, code: "bad code <x>" }), "op").providerCode).toBeNull();
  });

  it("callStripe passes results through and maps failures", async () => {
    expect(await callStripe("op", async () => 42)).toBe(42);
    await expect(callStripe("op", async () => { throw new E.StripeRateLimitError({ statusCode: 429 }); })).rejects.toMatchObject({ kind: "RATE_LIMITED" });
  });
});
