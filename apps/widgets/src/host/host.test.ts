import { describe, expect, it } from "vitest";
import { hostCannotCall } from "./bridge.ts";
import { newIdempotencyKey } from "./idempotency.ts";
import { isOpenableUrl } from "./safeLink.ts";
import { toOutcome } from "./toolOutcome.ts";

describe("toOutcome", () => {
  it("keeps structuredContent and _meta of a successful result", () => {
    const o = toOutcome({ structuredContent: { a: 1 }, _meta: { "maple/cart_token": "t" } });
    expect(o).toEqual({ ok: true, data: { a: 1 }, meta: { "maple/cart_token": "t" }, error: null });
  });

  it("reads code and message of an isError result and drops fix_hint", () => {
    const o = toOutcome({ isError: true, structuredContent: { error: { code: "REVISION_CONFLICT", message: "Cart changed", retryable: true, fix_hint: "Call get_cart" } } });
    expect(o.ok).toBe(false);
    expect(o.error).toEqual({ code: "REVISION_CONFLICT", message: "Cart changed" });
    expect(JSON.stringify(o)).not.toContain("get_cart");
  });

  it("falls back to UNKNOWN with an empty message for malformed errors", () => {
    expect(toOutcome({ isError: true, structuredContent: "nope" }).error).toEqual({ code: "UNKNOWN", message: "" });
  });
});

describe("hostCannotCall", () => {
  it("only when the host says it takes no tool calls; a timeout or a lost answer leaves it open", () => {
    expect([{ code: -32601 }, { code: "CAPABILITY_NOT_SUPPORTED" }].map(hostCannotCall)).toEqual([true, true]);
    expect([{ code: "REQUEST_TIMEOUT" }, { code: -32000 }, new Error("x"), null].map(hostCannotCall)).toEqual([false, false, false, false]);
  });
});

describe("isOpenableUrl", () => {
  it.each([
    ["https://maple.test/checkout/chk_1#k=abc", true],
    ["http://localhost:3000/checkout/chk_1#k=abc", true],
    ["http://maple.test/checkout", false],
    ["javascript:alert(1)", false],
    ["data:text/html,hi", false],
    ["https://user:pw@maple.test/", false],
    ["not a url", false],
  ])("%s → %s", (url, expected) => {
    expect(isOpenableUrl(url)).toBe(expected);
  });
});

describe("newIdempotencyKey", () => {
  it("matches the contract format and differs per call", () => {
    const a = newIdempotencyKey("uc");
    expect(a).toMatch(/^[A-Za-z0-9_.:-]{8,128}$/);
    expect(newIdempotencyKey("uc")).not.toBe(a);
  });
});
