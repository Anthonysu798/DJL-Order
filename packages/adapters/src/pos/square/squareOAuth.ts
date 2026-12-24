// "Connect Square" (specs/02 §10.3): Square's own page asks the owner, we get a code and swap it for tokens. PKCE flow:
// the proof is the verifier we kept, so the app secret isn't needed by the API at all; only revoking needs it (worker).
// Docs (fetched 2026-12-24):
//   https://developer.squareup.com/docs/oauth-api/create-urls-for-square-authorization (authorize: client_id, scope, session,
//     state, code_challenge = base64url(SHA-256(verifier)), locale; redirect_uri only for dynamic ports, so the address
//     registered in Square's console is the only one)
//   https://developer.squareup.com/reference/square/o-auth-api/obtain-token (PKCE: code_verifier; refresh tokens are single
//     use and live 90 days; access tokens 30 days)
//   https://developer.squareup.com/docs/oauth-api/receive-and-manage-tokens (a code lives 5 minutes)
//   https://developer.squareup.com/docs/oauth-api/refresh-revoke-limit-scope (RevokeToken: "Client <secret>",
//     revoke_only_access_token)
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosOAuth, PosTokens } from "../types.ts";
import { createSquareHttp, SQUARE_BASE_URLS, type FetchLike, type SquareEnvironment } from "./squareHttp.ts";

/**
 * Only what we call: locations, menu, orders, and PAYMENTS_WRITE to mark an order as paid elsewhere (without it Square
 * never shows the ticket, https://developer.squareup.com/reference/square/orders-api/pay-order).
 */
export const SQUARE_SCOPES = ["MERCHANT_PROFILE_READ", "ITEMS_READ", "ORDERS_READ", "ORDERS_WRITE", "PAYMENTS_WRITE"] as const;

export interface SquareOAuthConfig {
  readonly environment: SquareEnvironment;
  readonly applicationId: string;
  /** Only the worker has it: ending a permission at Square. */
  readonly applicationSecret?: string;
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
}

/** Swapping a code runs while the owner waits; it is worth more than the 3 s of a menu page. */
const OAUTH_TIMEOUT_MS = 10_000;

interface TokenResponse { readonly access_token?: unknown; readonly refresh_token?: unknown; readonly expires_at?: unknown; readonly merchant_id?: unknown }

function toTokens(r: TokenResponse): PosTokens {
  const at = typeof r.expires_at === "string" ? Date.parse(r.expires_at) : Number.NaN;
  if (typeof r.access_token !== "string" || typeof r.refresh_token !== "string" || typeof r.merchant_id !== "string" || Number.isNaN(at)) {
    throw new PosAdapterError("UNAVAILABLE", "Square ObtainToken answered without tokens", { outcomeUnknown: true });
  }
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: new Date(at), externalMerchantId: r.merchant_id };
}

export function createSquareOAuth(config: SquareOAuthConfig): PosOAuth {
  const http = createSquareHttp({ environment: config.environment, timeoutMs: config.timeoutMs ?? OAUTH_TIMEOUT_MS, ...(config.fetch ? { fetch: config.fetch } : {}) });
  const obtain = async (body: Record<string, string>) =>
    toTokens(await http.request<TokenResponse>(null, { method: "POST", path: "/oauth2/token", mutating: true, body: { client_id: config.applicationId, ...body } }));
  return {
    authorizeUrl({ state, codeChallenge, french }) {
      const url = new URL("/oauth2/authorize", SQUARE_BASE_URLS[config.environment]);
      const query = { client_id: config.applicationId, scope: SQUARE_SCOPES.join(" "), session: "false", state, code_challenge: codeChallenge, locale: french ? "fr-CA" : "en-CA" };
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
      return url.toString();
    },
    exchangeCode: (code, codeVerifier) => obtain({ grant_type: "authorization_code", code, code_verifier: codeVerifier }),
    refresh: (refreshToken) => obtain({ grant_type: "refresh_token", refresh_token: refreshToken }),
    async revoke(accessToken, wholeSeller) {
      if (!config.applicationSecret) throw new PosAdapterError("UNSUPPORTED", "The Square application secret is not configured here");
      await http.request(null, {
        method: "POST", path: "/oauth2/revoke", mutating: true, clientSecret: config.applicationSecret,
        body: { client_id: config.applicationId, access_token: accessToken, ...(wholeSeller ? {} : { revoke_only_access_token: true }) },
      });
    },
  };
}
