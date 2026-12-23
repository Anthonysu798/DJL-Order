import { describe, expect, it } from "vitest";
import { orderHref } from "./orderLink.ts";

const ORDER = "0192f0aa-1111-7000-8000-000000000001";

describe("orderHref", () => {
  it("puts the tracking token in the fragment, never the query", () => {
    const href = orderHref(ORDER, "abc.DEF_-1");
    expect(href).toBe(`/o/${ORDER}#t=abc.DEF_-1`);
    expect(href).not.toContain("?");
  });
  it("encodes anything unexpected in the token", () => {
    expect(orderHref(ORDER, "a b&c")).toBe(`/o/${ORDER}#t=a%20b%26c`);
  });
  it("falls back to the plain order path without a token", () => {
    expect(orderHref(ORDER, null)).toBe(`/o/${ORDER}`);
    expect(orderHref(ORDER, undefined)).toBe(`/o/${ORDER}`);
  });
});
