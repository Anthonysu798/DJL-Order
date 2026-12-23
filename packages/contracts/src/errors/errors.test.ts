import { describe, expect, it } from "vitest";
import { AppError, ErrorEnvelopeSchema, httpStatusFor } from "./envelope.ts";

describe("error envelope", () => {
  it("AppError serializes to a valid envelope error with the code's retryable flag", () => {
    const err = new AppError("RATE_LIMITED", "Too many requests", { retry_after_s: 30 });
    expect(ErrorEnvelopeSchema.parse({ request_id: "req_1", error: err.toJSON() }).error).toEqual({
      code: "RATE_LIMITED", message: "Too many requests", retryable: true, details: { retry_after_s: 30 },
    });
    expect(httpStatusFor("NOT_FOUND")).toBe(404);
  });

  it("rejects unknown codes and unknown keys", () => {
    expect(() => ErrorEnvelopeSchema.parse({ request_id: "r", error: { code: "NOPE", message: "", retryable: false } })).toThrow();
    expect(() => ErrorEnvelopeSchema.parse({ request_id: "r", error: { code: "INTERNAL", message: "", retryable: true, stack: "x" } })).toThrow();
  });
});
