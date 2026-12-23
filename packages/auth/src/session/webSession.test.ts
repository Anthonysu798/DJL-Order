import { describe, expect, it } from "vitest";
import { destinationHash, hashSessionToken, issueOtp, issueSessionToken, normalizeEmail, otpMatches } from "./webSession.ts";

const pepper = new Uint8Array(32).fill(7);
const challenge = "0190a8f0-0000-7000-8000-000000000001";

describe("web sessions and OTP (SEC-013/014)", () => {
  it("stores only an HMAC of the session token and rejects malformed cookies", () => {
    const { token, hash } = issueSessionToken(pepper);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashSessionToken(token, pepper)?.equals(hash)).toBe(true);
    expect(hashSessionToken("not-a-token", pepper)).toBeNull();
    expect(hashSessionToken(undefined, pepper)).toBeNull();
  });

  it("binds a code to its challenge", () => {
    const { code, hash } = issueOtp(challenge, pepper);
    expect(code).toMatch(/^\d{6}$/);
    expect(otpMatches(code, challenge, hash, pepper)).toBe(true);
    expect(otpMatches(code, "0190a8f0-0000-7000-8000-000000000002", hash, pepper)).toBe(false);
    expect(otpMatches("12345", challenge, hash, pepper)).toBe(false);
  });

  it("normalizes emails and hashes destinations without keeping them", () => {
    expect(normalizeEmail("  Owner@Chatime.TEST ")).toBe("owner@chatime.test");
    expect(normalizeEmail("nope")).toBeNull();
    expect(destinationHash("a@b.co", pepper).toString("hex")).not.toContain("a@b");
  });

  it("refuses short peppers", () => {
    expect(() => issueSessionToken(new Uint8Array(8))).toThrow(/32 bytes/);
  });
});
