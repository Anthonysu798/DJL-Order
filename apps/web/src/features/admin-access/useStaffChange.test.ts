// When a staff change goes again under the same Idempotency-Key (09 §12): only while its outcome is not known here.
import { describe, expect, it } from "vitest";
import { ApiFailure } from "../api/index.ts";
import { unanswered } from "./useStaffChange.ts";

describe("unanswered", () => {
  it("keeps the key for a second step that is due, a lost connection, a server error and a first try still running", () => {
    for (const e of [new ApiFailure(401, "STEP_UP_REQUIRED", ""), new ApiFailure(0, "OFFLINE", ""), new ApiFailure(500, "INTERNAL", ""), new ApiFailure(503, "RETRYABLE", ""),
      new ApiFailure(409, "IDEMPOTENCY_CONFLICT", "", { reason: "IN_PROGRESS" })]) expect(unanswered(e), e.code).toBe(true);
  });

  it("takes a new key after a refusal, a key used for other words, or an error of the page itself", () => {
    for (const e of [new ApiFailure(400, "VALIDATION_FAILED", ""), new ApiFailure(409, "INVALID_TRANSITION", "", { reason: "ALREADY_STAFF" }), new ApiFailure(409, "IDEMPOTENCY_CONFLICT", ""),
      new ApiFailure(404, "NOT_FOUND", ""), new Error("page")]) expect(unanswered(e)).toBe(false);
  });
});
