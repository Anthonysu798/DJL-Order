import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { courierProblem } from "./courierErrors.ts";

const refused = (code: string, details: Record<string, unknown> = {}) => courierProblem(new ApiFailure(400, code, "x", details));

describe("courier errors", () => {
  it("says what to do: sign in again, copy the keys again, disconnect first, wait", () => {
    expect(refused("STEP_UP_REQUIRED")).toEqual({ key: "couriers.errors.signIn", signIn: true });
    expect(refused("VALIDATION_FAILED", { reason: "KEYS_REFUSED" })).toEqual({ key: "couriers.errors.keys", signIn: false });
    expect(refused("INVALID_TRANSITION", { reason: "OTHER_ACCOUNT" }).key).toBe("couriers.errors.other");
    expect(refused("PROVIDER_UNAVAILABLE").key).toBe("couriers.errors.noAnswer");
    expect(refused("RATE_LIMITED").key).toBe("couriers.errors.tooMany");
    expect(courierProblem(new Error("boom")).key).toBe("shell.errors.actionFailed");
  });
});
