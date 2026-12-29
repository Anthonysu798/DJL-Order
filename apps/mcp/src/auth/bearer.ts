// Optional bearer auth (specs/06 §3): no Authorization header → anonymous; a bad token → 401 + WWW-Authenticate.
import {
  getOAuthProtectedResourceMetadataUrl, OAuthError, OAuthErrorCode, requireBearerAuth, type AuthInfo,
} from "@modelcontextprotocol/server";
import { AccessTokenError, verifyAccessToken, type AccessTokenConfig } from "@maple/auth";

export type BearerCheck = (request: Request) => Promise<AuthInfo | Response | undefined>;

/** A server without a sign-in service (config.oauth null): guests are welcome, and no token can be good. */
export const noAccounts: BearerCheck = async (request) => (request.headers.has("authorization")
  ? Response.json({ error: "invalid_token", error_description: "Accounts can't be connected here yet" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' } })
  : undefined);

export function optionalBearer(resourceUrl: URL, tokenConfig: AccessTokenConfig): BearerCheck {
  const required = requireBearerAuth({
    verifier: {
      async verifyAccessToken(token: string): Promise<AuthInfo> {
        try {
          const v = await verifyAccessToken(token, tokenConfig);
          return {
            token, clientId: v.clientId, scopes: v.scopes, expiresAt: v.expiresAt, resource: new URL(v.resource),
            extra: { subject: v.subject },
          };
        } catch (error) {
          // The reason is safe to surface; the token never is.
          const reason = error instanceof AccessTokenError ? error.reason : "malformed";
          throw new OAuthError(OAuthErrorCode.InvalidToken, `Invalid access token (${reason})`);
        }
      },
    },
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resourceUrl),
    expectedResource: resourceUrl,
  });
  return async (request) => (request.headers.has("authorization") ? required(request) : undefined);
}
