import { describe, expect, it } from "vitest";
import { AFTER_SIGN_IN, safeNext } from "./safeNext.ts";

describe("where sign-in sends somebody afterwards", () => {
  it("follows paths on the customer site", () => {
    for (const ok of ["/", "/account", "/account/", "/account/addresses/new", "/account/addresses/new?return=chat", "/account/payment-methods", "/cart", "/search",
      "/search?mode=PICKUP&q=pho+bowl", "/c/chk_018f3c2a-7b1e-7c3d-9a41-5d2e8f6b0c11", "/o/ord_018f3c2a", "/help", "/help/orders/ord_018f3c2a", "/s/pho-corner", "/invite/ABCDEFGH"]) {
      expect(safeNext(ok), ok).toBe(ok);
    }
  });
  it("keeps a language prefix that the site knows", () => {
    expect(safeNext("/fr/account/credits")).toBe("/fr/account/credits");
    expect(safeNext("/zh-hant/cart")).toBe("/zh-hant/cart");
    expect(safeNext("/fr")).toBe("/fr");
    expect(safeNext("/de/account")).toBe(AFTER_SIGN_IN);
  });
  it("falls back to the account page when nothing usable is given", () => {
    for (const none of [undefined, null, "", [], "account", "/account".padEnd(600, "a")]) expect(safeNext(none)).toBe(AFTER_SIGN_IN);
    expect(safeNext(["/cart", "https://example.com"])).toBe("/cart");
  });
  it("never leaves the site (open redirect)", () => {
    for (const bad of ["https://example.com", "//example.com", "//example.com/account", "/\\example.com", "/account//example.com", "/account/..//example.com",
      "/account/../m", "/account/%2e%2e/m", "/account\n/x", "/account@example.com", "/account#k=1", "javascript:alert(1)", "/account?next=https://example.com",
      "/account?a=b#c", " /account", "/s/pho corner"]) {
      expect(safeNext(bad), bad).toBe(AFTER_SIGN_IN);
    }
  });
  it("never opens another area of this site, or this page again", () => {
    for (const other of ["/m", "/m/orders", "/admin", "/onboarding", "/sign-in", "/restaurants", "/d/abc", "/g/abc", "/cart/x", "/search/x", "/accounts", "/sx",
      "/account/sign-in", "/account/sign-in?next=/cart", "/fr/account/sign-in", "/fr/m"]) {
      expect(safeNext(other), other).toBe(AFTER_SIGN_IN);
    }
  });
});
