import { describe, expect, it } from "vitest";
import { canonicalJson } from "./canonicalJson.ts";

describe("canonicalJson (RFC 8785)", () => {
  it("sorts keys at every level and drops undefined members", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: null }], c: "x" }, u: undefined })).toBe('{"a":{"c":"x","d":[2,{"y":null,"z":1}]},"b":1}');
  });

  it("is independent of insertion order and formats numbers like ES", () => {
    expect(canonicalJson({ x: 1e21, y: 0.1, z: -0 })).toBe(canonicalJson({ z: 0, y: 0.1, x: 1e21 }));
    expect(canonicalJson({ n: 1e21 })).toBe('{"n":1e+21}');
  });

  it("sorts by UTF-16 code units, not locale", () => {
    expect(canonicalJson({ "é": 1, z: 2, Z: 3 })).toBe('{"Z":3,"z":2,"é":1}');
  });

  it("refuses values JSON cannot carry exactly", () => {
    expect(() => canonicalJson({ a: 1n })).toThrow(/bigint/);
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(/non-finite/);
  });
});
