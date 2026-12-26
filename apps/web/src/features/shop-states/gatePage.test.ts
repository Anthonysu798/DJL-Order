import { describe, expect, it } from "vitest";
import { pageBehind, sameSitePath, signInHref } from "./gatePage.ts";

describe("where the gate sends people", () => {
  it("keeps a path on this site, with its query", () => {
    expect(sameSitePath("/account")).toBe("/account");
    expect(sameSitePath("/account/addresses/new?return=chat")).toBe("/account/addresses/new?return=chat");
    expect(sameSitePath("/c/0190a1b2-0000-7000-8000-000000000001")).toBe("/c/0190a1b2-0000-7000-8000-000000000001");
  });
  it("never leaves the site: anything that is not a plain path becomes the account page", () => {
    for (const bad of ["", "account", "//evil.example", "/\\evil.example", "https://evil.example/account", "javascript:alert(1)", "/a b", "/a\tb", "/a\nb", "/ok\\x", `/${"a".repeat(600)}`]) {
      expect(sameSitePath(bad), JSON.stringify(bad)).toBe("/account");
    }
  });
  it("does not come back to the sign-in page itself", () => {
    expect(sameSitePath("/account/sign-in")).toBe("/account");
    expect(sameSitePath("/account/sign-in?next=%2Faccount%2Fsign-in")).toBe("/account");
    expect(sameSitePath("/account/sign-in/verify")).toBe("/account");
  });
  it("carries the way back as one encoded value", () => {
    expect(signInHref("/account/addresses/new?return=chat")).toBe("/account/sign-in?next=%2Faccount%2Faddresses%2Fnew%3Freturn%3Dchat");
    expect(signInHref("//evil.example")).toBe("/account/sign-in?next=%2Faccount");
  });
});

describe("the page behind the gate", () => {
  it("is named from its address", () => {
    const label = (next: string) => pageBehind(next)?.label ?? null;
    expect(label("/account")).toBe("gate.page.account");
    expect(label("/account/")).toBe("gate.page.account");
    expect(label("/account/orders")).toBe("gate.page.orders");
    expect(label("/account/addresses/new?return=chat")).toBe("gate.page.addresses");
    expect(label("/account/credits")).toBe("gate.page.credits");
    expect(label("/account/invite")).toBe("gate.page.invite");
    expect(label("/account/payment-methods")).toBe("gate.page.cards");
    expect(label("/c/0190a1b2-0000-7000-8000-000000000001")).toBe("gate.page.checkout");
    expect(label("/o/0190a1b2-0000-7000-8000-000000000001")).toBe("gate.page.order");
  });
  it("is left out when the address says nothing we can name", () => {
    expect(pageBehind("/help/orders/1")).toBeNull();
    expect(pageBehind("/accounting")).toBeNull();
    expect(pageBehind("/cart")).toBeNull();
  });
});
