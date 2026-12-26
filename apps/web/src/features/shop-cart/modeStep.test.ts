import { describe, expect, it, vi } from "vitest";
import { modeStep } from "./useBag.ts";

vi.mock("next/navigation", () => ({ usePathname: () => "/cart", useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));

describe("the top bar's Pickup/Delivery switch and the cart", () => {
  const both = ["PICKUP", "DELIVERY"] as const;
  it("a press on the switch changes the order, on whichever page it was made", () => {
    expect(modeStep({ cart: "PICKUP", bar: "DELIVERY", moved: true, offered: both, onCartPage: true })).toBe("changeCart");
    expect(modeStep({ cart: "PICKUP", bar: "DELIVERY", moved: true, offered: both, onCartPage: false })).toBe("changeCart");
  });
  it("opening the cart never changes the order: the switch shows what the order says", () => {
    expect(modeStep({ cart: "DELIVERY", bar: "PICKUP", moved: false, offered: both, onCartPage: true })).toBe("showCart");
  });
  it("a restaurant that doesn't offer it keeps the order, and the switch says so on the cart page", () => {
    expect(modeStep({ cart: "PICKUP", bar: "DELIVERY", moved: true, offered: ["PICKUP"], onCartPage: true })).toBe("showCart");
    expect(modeStep({ cart: "PICKUP", bar: "DELIVERY", moved: true, offered: ["PICKUP"], onCartPage: false })).toBeNull();
  });
  it("nothing to do when they agree", () => {
    expect(modeStep({ cart: "PICKUP", bar: "PICKUP", moved: true, offered: both, onCartPage: true })).toBeNull();
  });
});
