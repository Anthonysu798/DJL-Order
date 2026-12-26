import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { needsSignIn } from "../sign-in-again/index.ts";
import { posErrorKey } from "./posApi.ts";

describe("what the owner reads when Square says no", () => {
  it("names the reason, else the kind, else a plain sentence", () => {
    expect(posErrorKey(new ApiFailure(409, "INVALID_TRANSITION", "x", { reason: "LOCATION_TAKEN" }))).toBe("pos.errors.taken");
    expect(posErrorKey(new ApiFailure(503, "PROVIDER_UNAVAILABLE", "x", { reason: "SWITCHED_OFF" }))).toBe("pos.notAvailable");
    expect(posErrorKey(new ApiFailure(503, "PROVIDER_UNAVAILABLE", "x"))).toBe("pos.errors.unavailable");
    expect(posErrorKey(new ApiFailure(403, "ROLE_NOT_ALLOWED", "x"))).toBe("pos.ownerOnly");
    expect(posErrorKey(new Error("x"))).toBe("shell.errors.actionFailed");
    expect(needsSignIn(new ApiFailure(401, "STEP_UP_REQUIRED", "x"))).toBe(true);
  });
});
