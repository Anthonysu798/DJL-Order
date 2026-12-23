import { describe, expect, it } from "vitest";
import { cardStatusTone, paymentsProblem } from "./paymentsModel.ts";

describe("cardStatusTone", () => {
  it("puts the hue on the dot only for real states", () => {
    expect(cardStatusTone("active")).toBe("success");
    expect(cardStatusTone("pending")).toBe("warning");
    expect(cardStatusTone("inactive")).toBe("danger");
    expect(cardStatusTone("none")).toBe("neutral");
  });
});

describe("paymentsProblem", () => {
  it("sends step-up to sign-in and hides other stores", () => {
    expect(paymentsProblem("STEP_UP_REQUIRED")).toEqual({ key: "payments.errors.stepUp", signIn: true });
    expect(paymentsProblem("NOT_FOUND").key).toBe("shell.errors.roleNotAllowed");
    expect(paymentsProblem("MERCHANT_PAYMENTS_UNAVAILABLE").key).toBe("payments.errors.unavailable");
    expect(paymentsProblem("INTERNAL")).toEqual({ key: "payments.errors.failed", signIn: false });
  });
});
