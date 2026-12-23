import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { passkeyProblem } from "./passkeyApi.ts";

const named = (name: string) => Object.assign(new Error("x"), { name });

describe("passkeyProblem", () => {
  it("closing the dialog is told apart from a key that was refused", () => {
    expect(passkeyProblem(named("NotAllowedError"))).toBe("canceled");
    expect(passkeyProblem(named("InvalidStateError"))).toBe("exists");
    expect(passkeyProblem(named("SecurityError"))).toBe("failed");
    expect(passkeyProblem(new ApiFailure(422, "OTP_INVALID", "x"))).toBe("refused");
    expect(passkeyProblem(new ApiFailure(401, "STEP_UP_REQUIRED", "x"))).toBe("stepUp");
    expect(passkeyProblem(new ApiFailure(409, "INVALID_TRANSITION", "x", { reason: "LAST_FACTOR" }))).toBe("last");
  });
});
