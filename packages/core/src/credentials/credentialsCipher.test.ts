import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "./credentialsCipher.ts";
import { credentialsRing, keyVersion, keysOf } from "./credentialsKey.ts";

const OLD = "33".repeat(32);
const NEW = "44".repeat(32);
const row = { id: "0193-a", storeId: "store-1", provider: "UBER_DIRECT" };
const secret = { clientId: "abc", clientSecret: "very-secret-value" };
const first = (ring: Uint8Array) => keysOf(ring)[0] as Uint8Array;

describe("credentials cipher (M11 lane E)", () => {
  const sealed = sealSecret(first(credentialsRing(OLD)), row, secret);

  it("opens what it sealed, never holds it in the clear, and seals differently each time", () => {
    expect(openSecret(credentialsRing(OLD), row, sealed)).toEqual(secret);
    expect(sealed.includes("very-secret-value")).toBe(false);
    expect(sealSecret(first(credentialsRing(OLD)), row, secret).equals(sealed)).toBe(false);
  });

  it("doesn't open for another row, store or provider, or when altered or cut", () => {
    const ring = credentialsRing(OLD);
    for (const other of [{ ...row, id: "0193-b" }, { ...row, storeId: "store-2" }, { ...row, provider: "SQUARE" }]) {
      expect(() => openSecret(ring, other, sealed)).toThrow("can't be opened");
    }
    const altered = Buffer.from(sealed);
    altered.writeUInt8(altered.readUInt8(altered.length - 1) ^ 1, altered.length - 1);
    expect(() => openSecret(ring, row, altered)).toThrow("can't be opened");
    expect(() => openSecret(ring, row, sealed.subarray(0, 20))).toThrow("can't be opened");
  });

  it("reads with the old key while it is being changed, and names the two keys differently", () => {
    expect(openSecret(credentialsRing(NEW, OLD), row, sealed)).toEqual(secret);
    expect(() => openSecret(credentialsRing(NEW), row, sealed)).toThrow("can't be opened");
    expect(keyVersion(first(credentialsRing(NEW)))).not.toBe(keyVersion(first(credentialsRing(OLD))));
    expect(() => credentialsRing("abc")).toThrow(/64 hex/);
    expect(() => credentialsRing(NEW, NEW)).toThrow(/old key/);
  });
});
