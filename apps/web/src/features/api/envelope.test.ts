import { describe, expect, it } from "vitest";
import { unwrapEnvelope } from "./envelope.ts";

describe("unwrapEnvelope", () => {
  it("returns data from a success envelope", () => {
    expect(unwrapEnvelope<{ a: number }>({ request_id: "req_1", data: { a: 1 } })).toEqual({ a: 1 });
  });
  it("passes bare bodies through untouched", () => {
    expect(unwrapEnvelope<{ data: number }>({ data: 2 })).toEqual({ data: 2 });
    expect(unwrapEnvelope<null>(null)).toBeNull();
  });
});
