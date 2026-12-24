import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { mayHaveWorked, stopFailureOf } from "./stopFailure.ts";

describe("a food-safety stop that failed", () => {
  it("names the real reason", () => {
    expect(stopFailureOf(new ApiFailure(0, "OFFLINE", ""))).toBe("offline");
    expect(stopFailureOf(new ApiFailure(403, "ROLE_NOT_ALLOWED", ""))).toBe("role");
    expect(stopFailureOf(new ApiFailure(422, "UNSAFE_TEXT", ""))).toBe("words");
    expect(stopFailureOf(new ApiFailure(429, "RATE_LIMITED", "", { reason: "STOPS_OPEN" }))).toBe("many");
    expect(stopFailureOf(new ApiFailure(409, "INVALID_TRANSITION", ""))).toBe("state");
    expect(stopFailureOf(new ApiFailure(503, "PROVIDER_UNAVAILABLE", ""))).toBe("other");
  });
  it("a refusal is final; a lost answer is not, so the store is asked", () => {
    expect(mayHaveWorked(new ApiFailure(0, "OFFLINE", ""))).toBe(true);
    expect(mayHaveWorked(new ApiFailure(502, "INTERNAL", ""))).toBe(true);
    expect(mayHaveWorked(new ApiFailure(403, "ROLE_NOT_ALLOWED", ""))).toBe(false);
  });
});
