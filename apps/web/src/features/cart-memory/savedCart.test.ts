import { describe, expect, it } from "vitest";
import { parseSavedCart, type SavedCart } from "./savedCart.ts";

const cart: SavedCart = {
  cartId: "00000000-0000-7000-8000-000000000101", token: "a".repeat(43), revision: 2, slug: "boba-lab-king", storeName: "Boba Lab", count: 2, subtotalCents: 1398, modes: ["PICKUP"],
};

describe("saved cart", () => {
  it("round-trips", () => { expect(parseSavedCart(JSON.stringify(cart))).toEqual(cart); });
  it("treats anything malformed as no cart", () => {
    for (const raw of [null, "", "{", "null", "[]", JSON.stringify({ ...cart, cartId: "../x" }), JSON.stringify({ ...cart, slug: "//evil.example" }), JSON.stringify({ ...cart, count: -1 }), JSON.stringify({ ...cart, revision: "2" })]) {
      expect(parseSavedCart(raw), String(raw)).toBeNull();
    }
  });
  it("drops a token that cannot be one and modes it does not know", () => {
    expect(parseSavedCart(JSON.stringify({ ...cart, token: "x\r\nEvil: 1", modes: ["DRONE", "DELIVERY"] }))).toMatchObject({ token: null, modes: ["DELIVERY"] });
  });
});
