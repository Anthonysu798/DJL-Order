import { describe, expect, it } from "vitest";
import { CheckoutContactBody, CheckoutLinkKey, CreateQuoteBody, UpdateCartBody } from "./index.ts";

const ID = "0190f0a0-0000-7000-8000-000000000001";

describe("cart contracts", () => {
  it("accepts an atomic batch and defaults option quantity to 1", () => {
    const body = UpdateCartBody.parse({ expected_revision: 2, operations: [
      { op: "add", item_key: "taro-milk-tea", quantity: 1, options: [{ group_key: "size", option_key: "large" }] },
      { op: "set_quantity", line_id: ID, quantity: 0 },
    ] });
    const add = body.operations?.[0];
    expect(add?.op === "add" && add.options[0]?.quantity).toBe(1);
  });

  it("rejects unknown keys, empty batches and out-of-range quantities (CART-004, CART-013)", () => {
    expect(() => UpdateCartBody.parse({ expected_revision: 0, operations: [] })).toThrow();
    expect(() => UpdateCartBody.parse({ expected_revision: 0, operations: [{ op: "add", item_key: "x", quantity: 100 }] })).toThrow();
    expect(() => UpdateCartBody.parse({ expected_revision: 0, operations: [{ op: "remove", line_id: ID, price_cents: 1 }] })).toThrow();
  });

  it("only allows the documented tip shapes", () => {
    expect(CreateQuoteBody.parse({ expected_revision: 0, fulfillment: "PICKUP", tip: { percent: 15 } }).tip).toEqual({ percent: 15 });
    expect(() => CreateQuoteBody.parse({ expected_revision: 0, fulfillment: "PICKUP", tip: { percent: 12 } })).toThrow();
    expect(() => CreateQuoteBody.parse({ expected_revision: 0, fulfillment: "PICKUP", tip: { amount_cents: 20_001 } })).toThrow();
  });

  it("CHK-007: marketing consent defaults to false", () => {
    const c = CheckoutContactBody.parse({ email: "a@b.test", phone: null, first_name: "Wei", last_initial: "L" });
    expect(c.marketing_opt_in).toBe(false);
  });

  it("link keys are 43-char base64url", () => {
    expect(CheckoutLinkKey.safeParse("A".repeat(43)).success).toBe(true);
    expect(CheckoutLinkKey.safeParse("A".repeat(42)).success).toBe(false);
    expect(CheckoutLinkKey.safeParse("A".repeat(42) + "=").success).toBe(false);
  });
});
