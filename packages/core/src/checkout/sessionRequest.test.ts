import { expect, it } from "vitest";
import { checkoutReturnUrl } from "./sessionRequest.ts";

it("a bank's own page sends the customer back to the checkout with the marker the page looks for", () => {
  expect(checkoutReturnUrl("https://order.test", "chk")).toBe("https://order.test/c/chk?paid=1");
});
