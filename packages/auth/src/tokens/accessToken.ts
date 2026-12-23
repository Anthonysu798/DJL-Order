// OAuth 2.1 access-token verification for the MCP resource server (specs/06 §11, specs/14 RT-030).
// Rules: signature by the auth server's JWKS; RS256/ES256 only; iss exact; aud exactly our resource (single value);
// exp present and lifetime ≤ 60 min; sub present. Tokens are never forwarded anywhere (no passthrough).
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { parseScopes, type Scope } from "./scopes.ts";

export const ALLOWED_ALGORITHMS = ["RS256", "ES256"] as const;
const MAX_LIFETIME_SECONDS = 3600;

export interface AccessTokenConfig {
  readonly issuer: string;
  /** Our MCP resource URL, e.g. https://mcp.example.ca/mcp. */
  readonly resource: string;
  readonly keys: JWTVerifyGetKey;
  readonly clockToleranceSeconds?: number;
  readonly now?: () => Date;
}

export interface VerifiedAccessToken {
  readonly subject: string;
  readonly clientId: string;
  readonly scopes: Scope[];
  readonly expiresAt: number;
  readonly resource: string;
}

export type AccessTokenFailure = "malformed" | "bad_signature" | "expired" | "wrong_issuer" | "wrong_audience" | "too_long_lived" | "missing_claims";

/** Thrown for every rejected token. `reason` is safe to log; the token itself never is. */
export class AccessTokenError extends Error {
  readonly reason: AccessTokenFailure;
  constructor(reason: AccessTokenFailure) {
    super(`invalid access token: ${reason}`);
    this.reason = reason;
    this.name = "AccessTokenError";
  }
}

export function remoteKeys(jwksUrl: string): JWTVerifyGetKey {
  const url = new URL(jwksUrl);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) throw new Error("JWKS URL must use https");
  return createRemoteJWKSet(url, { timeoutDuration: 3_000, cooldownDuration: 30_000, cacheMaxAge: 600_000 });
}

function classify(error: unknown): AccessTokenFailure {
  if (error instanceof errors.JWTExpired) return "expired";
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === "iss") return "wrong_issuer";
    if (error.claim === "aud") return "wrong_audience";
    return "missing_claims";
  }
  if (error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JWKSNoMatchingKey) return "bad_signature";
  return "malformed";
}

export async function verifyAccessToken(token: string, config: AccessTokenConfig): Promise<VerifiedAccessToken> {
  if (token.length > 8_192) throw new AccessTokenError("malformed");
  let payload;
  try {
    ({ payload } = await jwtVerify(token, config.keys, {
      algorithms: [...ALLOWED_ALGORITHMS],
      issuer: config.issuer,
      audience: config.resource,
      requiredClaims: ["exp", "iat", "sub"],
      clockTolerance: config.clockToleranceSeconds ?? 30,
      ...(config.now ? { currentDate: config.now() } : {}),
    }));
  } catch (error) {
    throw new AccessTokenError(classify(error));
  }
  // jose accepts aud arrays that merely include us; a token minted for several resources could be replayed elsewhere.
  if (Array.isArray(payload.aud) && payload.aud.length !== 1) throw new AccessTokenError("wrong_audience");
  const { exp, iat, sub } = payload;
  if (typeof exp !== "number" || typeof iat !== "number" || typeof sub !== "string" || sub === "") {
    throw new AccessTokenError("missing_claims");
  }
  if (exp - iat > MAX_LIFETIME_SECONDS) throw new AccessTokenError("too_long_lived");
  const clientId = typeof payload.client_id === "string" ? payload.client_id : typeof payload.azp === "string" ? payload.azp : "";
  if (clientId === "") throw new AccessTokenError("missing_claims");
  return { subject: sub, clientId, scopes: parseScopes(payload.scope), expiresAt: exp, resource: config.resource };
}
