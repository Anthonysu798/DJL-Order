// https://docs.stripe.com/api/payouts/object.md
import { describe, expect, it } from "vitest";
import { fakeStripeClient } from "./fakeStripeClient.test-support.ts";
import { StripePaymentsAdapter } from "./StripePaymentsAdapter.ts";

describe("payouts of a restaurant's account (04 §11)", () => {
  it("reads one with the restaurant's account header and leaves the bank account behind", async () => {
    const client = fakeStripeClient();
    const adapter = new StripePaymentsAdapter({ apiKey: "rk_test_x", publishableKey: "pk_test_x" }, client);
    const p = await adapter.retrievePayout("po_test_1", "acct_test_1");
    expect(client.payouts.retrieve).toHaveBeenCalledWith("po_test_1", {}, { stripeAccount: "acct_test_1" });
    expect(p).toEqual({ id: "po_test_1", amountCents: 48_210, currency: "cad", status: "in_transit", arrivalOn: "2026-12-24", failureCode: null, livemode: false, createdAt: new Date(1_797_900_000_000) });
    expect(JSON.stringify(p)).not.toContain("ba_");
  });
  it("a status we don't know is refused instead of stored", async () => {
    const client = fakeStripeClient();
    client.payouts.retrieve.mockResolvedValueOnce({ id: "po", amount: 1, currency: "cad", status: "new_thing", arrival_date: 0, failure_code: null, livemode: false, created: 1 });
    await expect(new StripePaymentsAdapter({ apiKey: "rk_test_x", publishableKey: "pk_test_x" }, client).retrievePayout("po", "acct")).rejects.toMatchObject({ kind: "INVALID_STATE" });
  });
});
