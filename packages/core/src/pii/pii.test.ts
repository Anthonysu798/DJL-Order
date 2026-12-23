import { describe, expect, it } from "vitest";
import { decryptPii, encryptPii, isCurrent } from "./piiCipher.ts";
import { piiRing } from "./piiRing.ts";

const OLD = "11".repeat(32);
const NEW = "22".repeat(32);

describe("PII key ring (SEC-022)", () => {
  const before = encryptPii(piiRing(OLD), "+14165550101");

  it("reads what the old key wrote and writes with the new one", () => {
    const both = piiRing(NEW, OLD);
    expect(decryptPii(both, before)).toBe("+14165550101");
    expect(isCurrent(both, before)).toBe(false);
    const after = encryptPii(both, "+14165550101");
    expect(isCurrent(both, after)).toBe(true);
    expect(decryptPii(piiRing(NEW), after)).toBe("+14165550101");
    expect(() => decryptPii(piiRing(OLD), after)).toThrow();
  });

  it("refuses the old key once it is gone, and anything altered", () => {
    expect(() => decryptPii(piiRing(NEW), before)).toThrow();
    const altered = Buffer.from(before);
    altered.writeUInt8(altered.readUInt8(altered.length - 1) ^ 1, altered.length - 1);
    expect(() => decryptPii(piiRing(NEW, OLD), altered)).toThrow();
  });

  it("refuses a value cut off inside its authentication tag", () => {
    const cut = encryptPii(piiRing(NEW), "").subarray(0, 17); // 4 of the 16 tag bytes
    expect(isCurrent(piiRing(NEW), cut)).toBe(false);
    expect(() => decryptPii(piiRing(NEW), cut)).toThrow();
  });

  it("refuses a malformed key and the same key twice", () => {
    expect(() => piiRing("abc")).toThrow(/64 hex/);
    expect(() => piiRing(NEW, "abc")).toThrow(/64 hex/);
    expect(() => piiRing(NEW, NEW)).toThrow(/old key/);
  });
});
