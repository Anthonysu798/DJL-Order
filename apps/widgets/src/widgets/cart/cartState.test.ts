import { describe, expect, it } from "vitest";
import { ok, sampleCart, sampleQuote, SAMPLE_TOKEN } from "../../samples/index.ts";
import { canEdit, cartReducer, initialCartState, quoteStatus } from "./cartState.ts";

const NOW = Date.parse("2026-12-21T17:00:00Z");

describe("cart widget state", () => {
  it("starts from a cart result and picks up the guest token from _meta", () => {
    const s = initialCartState(ok(sampleCart, { "maple/cart_token": SAMPLE_TOKEN }));
    expect(s.cart?.revision).toBe(3);
    expect(s.ref).toEqual({ cart_id: sampleCart.cart_id, cart_token: SAMPLE_TOKEN });
    expect(quoteStatus(s, NOW)).toBe("none");
    expect(canEdit(s)).toBe(true);
  });

  it("starts from a quote_order result using the cart in _meta", () => {
    const s = initialCartState(ok(sampleQuote, { "maple/cart": sampleCart }));
    expect(s.quote?.revision).toBe(3);
    expect(quoteStatus(s, NOW)).toBe("fresh");
  });

  it("marks the quote stale when the cart revision moves or the quote expires", () => {
    const s = initialCartState(ok(sampleQuote, { "maple/cart": sampleCart }));
    const moved = cartReducer(s, { type: "cart", cart: { ...sampleCart, revision: 4 } });
    expect(quoteStatus(moved, NOW)).toBe("stale");
    expect(quoteStatus(s, Date.parse("2031-01-01T00:00:00Z"))).toBe("stale");
  });

  it("stops editing once a checkout link exists and while busy", () => {
    const s = initialCartState(ok(sampleCart));
    expect(canEdit(cartReducer(s, { type: "busy", busy: "update" }))).toBe(false);
    expect(canEdit(cartReducer(s, { type: "checkout", url: "https://maple.test/c#k=1" }))).toBe(false);
  });

  it("keeps the newer cart that came with a conflict error", () => {
    const s = initialCartState(ok(sampleCart));
    const next = cartReducer(s, { type: "error", error: { code: "REVISION_CONFLICT", message: "Changed" }, cart: { ...sampleCart, revision: 9 } });
    expect(next.cart?.revision).toBe(9);
    expect(next.error?.code).toBe("REVISION_CONFLICT");
  });

  it("has no cart when a quote arrives without the quoted cart", () => {
    expect(initialCartState(ok(sampleQuote)).cart).toBeNull();
  });
});
