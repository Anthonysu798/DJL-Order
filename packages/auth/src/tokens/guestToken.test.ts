import { describe, expect, it } from "vitest";
import { guestTokenMatches, hashGuestToken, issueGuestToken } from "./guestToken.ts";

const pepper = new Uint8Array(32).fill(7);

describe("guest cart tokens", () => {
  it("issues 256-bit base64url tokens and stores only the HMAC", () => {
    const { token, hash } = issueGuestToken(pepper);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash.toString("hex")).not.toContain(Buffer.from(token).toString("hex"));
    expect(guestTokenMatches(token, hash, pepper)).toBe(true);
  });

  it("rejects other tokens, other peppers and malformed input", () => {
    const a = issueGuestToken(pepper);
    const b = issueGuestToken(pepper);
    expect(guestTokenMatches(b.token, a.hash, pepper)).toBe(false);
    expect(guestTokenMatches(a.token, a.hash, new Uint8Array(32).fill(8))).toBe(false);
    expect(guestTokenMatches(`${a.token}x`, a.hash, pepper)).toBe(false);
    expect(guestTokenMatches("' OR 1=1 --", a.hash, pepper)).toBe(false);
  });

  it("refuses a short pepper", () => {
    expect(() => hashGuestToken("x", new Uint8Array(16))).toThrow(/32 bytes/);
  });
});
