import { expect, it } from "vitest";
import { confirmArgs } from "./confirmArgs.ts";

it("never sends a return address: the session has one, and Stripe.js refuses a second", () => {
  expect(confirmArgs()).toEqual({ redirect: "if_required" });
});
