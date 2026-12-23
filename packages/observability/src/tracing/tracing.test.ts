import { describe, expect, it } from "vitest";
import { safeAttributes, withSpan } from "./tracing.ts";

describe("tracing", () => {
  it("keeps only redacted primitive attributes", () => {
    expect(safeAttributes({ store_id: "str_1", email: "a@b.co", note: "call 4165550123", nested: { a: 1 }, n: 3 }))
      .toEqual({ store_id: "str_1", email: "[REDACTED]", note: "call [PHONE]", n: 3 });
  });

  it("returns the function's value and rethrows its error (no SDK installed = no-op tracer)", async () => {
    await expect(withSpan("ok", {}, async () => 42)).resolves.toBe(42);
    await expect(withSpan("bad", {}, async () => { throw new Error("x"); })).rejects.toThrow("x");
  });
});
