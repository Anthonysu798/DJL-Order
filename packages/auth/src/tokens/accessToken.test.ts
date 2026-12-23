// RT-030 (specs/14): forged, mis-addressed, expired and downgraded tokens are rejected.
import { createHmac } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { AccessTokenError, verifyAccessToken, type AccessTokenConfig } from "./accessToken.ts";

const ISSUER = "https://auth.maple.test";
const RESOURCE = "https://mcp.maple.test/mcp";
const NOW = new Date("2026-12-20T12:00:00Z");
const nowSec = Math.floor(NOW.getTime() / 1000);
type Key = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

let signKey: Key;
let otherKey: Key;
let publicJwk: JWK;
let config: AccessTokenConfig;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256", { extractable: true });
  signKey = pair.privateKey;
  otherKey = (await generateKeyPair("ES256")).privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  config = { issuer: ISSUER, resource: RESOURCE, keys: createLocalJWKSet({ keys: [publicJwk] }), now: () => NOW };
});

interface Opts { claims?: Record<string, unknown>; iss?: string; aud?: string | string[]; iat?: number; exp?: number; kid?: string; key?: Key }
function sign(o: Opts = {}): Promise<string> {
  return new SignJWT({ scope: "orders:write orders:read admin:all", client_id: "chatgpt", ...o.claims })
    .setProtectedHeader({ alg: "ES256", kid: o.kid ?? "k1" })
    .setIssuer(o.iss ?? ISSUER)
    .setAudience(o.aud ?? RESOURCE)
    .setSubject("auth0|alice")
    .setIssuedAt(o.iat ?? nowSec - 60)
    .setExpirationTime(o.exp ?? nowSec + 600)
    .sign(o.key ?? signKey);
}

async function reason(token: string | Promise<string>): Promise<string> {
  try {
    await verifyAccessToken(await token, config);
    return "accepted";
  } catch (error) {
    expect(error).toBeInstanceOf(AccessTokenError);
    return (error as AccessTokenError).reason;
  }
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

describe("RT-030 access token verification", () => {
  it("accepts a valid token and keeps only known scopes", async () => {
    const v = await verifyAccessToken(await sign(), config);
    expect(v).toEqual({ subject: "auth0|alice", clientId: "chatgpt", scopes: ["orders:write", "orders:read"], expiresAt: nowSec + 600, resource: RESOURCE });
  });

  it("rejects a token for another resource (no token passthrough)", async () => {
    expect(await reason(sign({ aud: "https://api.other.test/mcp" }))).toBe("wrong_audience");
  });
  it("rejects a multi-audience token even if it includes us", async () => {
    expect(await reason(sign({ aud: [RESOURCE, "https://evil.test"] }))).toBe("wrong_audience");
  });
  it("rejects the wrong issuer", async () => {
    expect(await reason(sign({ iss: "https://evil.test" }))).toBe("wrong_issuer");
  });
  it("rejects an expired token", async () => {
    expect(await reason(sign({ iat: nowSec - 4000, exp: nowSec - 3600 }))).toBe("expired");
  });
  it("rejects tokens that live longer than 60 minutes", async () => {
    expect(await reason(sign({ exp: nowSec + 7200 }))).toBe("too_long_lived");
  });
  it("rejects a token signed by an unknown key", async () => {
    expect(await reason(sign({ key: otherKey }))).toBe("bad_signature");
  });
  it("rejects an unknown kid", async () => {
    expect(await reason(sign({ kid: "nope" }))).toBe("bad_signature");
  });
  it("rejects alg=none", async () => {
    const token = `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: ISSUER, aud: RESOURCE, sub: "x", iat: nowSec, exp: nowSec + 60, client_id: "c" })}.`;
    expect(await reason(token)).not.toBe("accepted");
  });
  it("rejects HS256 signed with the public key as secret (algorithm confusion)", async () => {
    const header = b64({ alg: "HS256", kid: "k1" });
    const body = b64({ iss: ISSUER, aud: RESOURCE, sub: "x", iat: nowSec, exp: nowSec + 60, client_id: "c" });
    const sig = createHmac("sha256", JSON.stringify(publicJwk)).update(`${header}.${body}`).digest("base64url");
    expect(await reason(`${header}.${body}.${sig}`)).not.toBe("accepted");
  });
  it("rejects a token without a client id", async () => {
    expect(await reason(sign({ claims: { client_id: undefined } }))).toBe("missing_claims");
  });
  it("rejects garbage and oversized input without throwing anything else", async () => {
    expect(await reason("not-a-jwt")).toBe("malformed");
    expect(await reason("a".repeat(10_000))).toBe("malformed");
  });
  it("never puts the token in the error message", async () => {
    const token = await sign({ aud: "https://other.test" });
    const message = await verifyAccessToken(token, config).then(() => "accepted", (e: Error) => `${e.message} ${e.stack ?? ""}`);
    expect(message).toMatch(/wrong_audience/);
    expect(message).not.toContain(token.split(".")[1] ?? "unreachable");
  });
});
