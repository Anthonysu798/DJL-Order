import { describe, expect, it } from "vitest";
import { sampleCart, sampleCheckout, sampleCompactMenu, sampleFullMenu, sampleOrder, sampleQuote, sampleSearch } from "../samples/index.ts";
import {
  isCancelResult, isCart, isCheckoutLink, isCompactMenu, isFullMenu, isOrderStatus, isQuote, isSearchResult, readCartRef, readChanges, readOrderRef,
} from "./guards.ts";

describe("guards", () => {
  it("accept the contract samples", () => {
    expect(isSearchResult(sampleSearch)).toBe(true);
    expect(isCompactMenu(sampleCompactMenu)).toBe(true);
    expect(isFullMenu(sampleFullMenu)).toBe(true);
    expect(isCart(sampleCart)).toBe(true);
    expect(isQuote(sampleQuote)).toBe(true);
    expect(isCheckoutLink(sampleCheckout)).toBe(true);
    expect(isOrderStatus(sampleOrder)).toBe(true);
    expect(isCancelResult({ result: "TOO_LATE", stage: "PREPARING", message: "x" })).toBe(true);
  });

  it("reject other shapes, including float money", () => {
    expect(isCart({ ...sampleCart, subtotal_cents: 35.5 })).toBe(false);
    expect(isQuote(sampleCart)).toBe(false);
    expect(isOrderStatus(null)).toBe(false);
    expect(isCancelResult(sampleOrder)).toBe(false);
    expect(isSearchResult({ location_label: "x", results: [{ name: 1 }] })).toBe(false);
  });

  it("reads the guest token from the first source that has one", () => {
    expect(readCartRef(sampleCart, {}, "tok")).toEqual({ cart_id: sampleCart.cart_id, cart_token: "tok" });
    expect(readCartRef(sampleCart, { cart_token: "first" }, "second").cart_token).toBe("first");
    expect(readCartRef(sampleCart, undefined)).toEqual({ cart_id: sampleCart.cart_id });
  });

  it("reads order refs and reorder changes", () => {
    expect(readOrderRef({ cart_id: "c", cart_token: "t", extra: 1 })).toEqual({ cart_id: "c", cart_token: "t" });
    expect(readOrderRef({ cart_token: "t" })).toBeNull();
    expect(readChanges({ changes: [{ item: "Soup", change: "UNAVAILABLE" }, { bad: true }] })).toEqual([{ item: "Soup", change: "UNAVAILABLE" }]);
  });
});
