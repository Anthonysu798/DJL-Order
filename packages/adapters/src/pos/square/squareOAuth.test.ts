// "Connect Square" against recorded shapes: https://developer.squareup.com/reference/square/o-auth-api/obtain-token
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PosAdapterError } from "../posAdapterError.ts";
import { createSquareOAuth } from "./squareOAuth.ts";

interface Call { readonly url: string; readonly auth: string | undefined; readonly body: Record<string, unknown> }
function setup(answer: () => Response, applicationSecret?: string) {
  const calls: Call[] = [];
  const oauth = createSquareOAuth({
    environment: "sandbox", applicationId: "sandbox-sq0idb-APP", ...(applicationSecret ? { applicationSecret } : {}),
    fetch: async (url, init) => { calls.push({ url, auth: (init.headers as Record<string, string>)["authorization"], body: JSON.parse(String(init.body)) as Record<string, unknown> }); return answer(); },
  });
  return { oauth, calls };
}
const TOKENS = { access_token: "EAAA-access", token_type: "bearer", expires_at: "2027-01-23T18:00:00Z", merchant_id: "MERCHANT_1", refresh_token: "EQAA-refresh", short_lived: false, refresh_token_expires_at: "2027-03-24T18:00:00Z" };
const ok = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });

describe("Square OAuth with PKCE (02 §10.3)", () => {
  it("sends the owner to Square's own page with the challenge, never the verifier or an address of ours", () => {
    const verifier = "v".repeat(64);
    const url = new URL(setup(ok({})).oauth.authorizeUrl({ state: "st", codeChallenge: createHash("sha256").update(verifier).digest("base64url"), french: true }));
    expect(url.origin + url.pathname).toBe("https://connect.squareupsandbox.com/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "sandbox-sq0idb-APP", scope: "MERCHANT_PROFILE_READ ITEMS_READ ORDERS_READ ORDERS_WRITE PAYMENTS_WRITE", session: "false", state: "st", locale: "fr-CA",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    expect(url.toString()).not.toContain(verifier);
  });

  it("swaps a code and renews without a secret, and reads the tokens", async () => {
    const { oauth, calls } = setup(ok(TOKENS));
    expect(await oauth.exchangeCode("sq0cgb-code", "the-verifier")).toEqual({ accessToken: "EAAA-access", refreshToken: "EQAA-refresh", expiresAt: new Date("2027-01-23T18:00:00Z"), externalMerchantId: "MERCHANT_1" });
    await oauth.refresh("EQAA-refresh");
    expect(calls.map((c) => [c.url, c.auth, c.body])).toEqual([
      ["https://connect.squareupsandbox.com/oauth2/token", undefined, { client_id: "sandbox-sq0idb-APP", grant_type: "authorization_code", code: "sq0cgb-code", code_verifier: "the-verifier" }],
      ["https://connect.squareupsandbox.com/oauth2/token", undefined, { client_id: "sandbox-sq0idb-APP", grant_type: "refresh_token", refresh_token: "EQAA-refresh" }],
    ]);
  });

  it("a refusal and a missing answer are told apart, and no token or code is in the error", async () => {
    const refused = setup(() => new Response(JSON.stringify({ errors: [{ code: "UNAUTHORIZED", detail: "code sq0cgb-code" }] }), { status: 401 })).oauth;
    const e = await refused.exchangeCode("sq0cgb-code", "the-verifier").catch((x: unknown) => x as PosAdapterError);
    expect(e).toMatchObject({ kind: "UNAUTHORIZED", outcomeUnknown: false });
    expect(JSON.stringify(e) + String((e as Error).message)).not.toMatch(/sq0cgb|the-verifier/);
    await expect(setup(() => new Response("", { status: 502 })).oauth.refresh("r")).rejects.toMatchObject({ kind: "UNAVAILABLE", outcomeUnknown: true });
    await expect(setup(ok({ token_type: "bearer" })).oauth.refresh("r")).rejects.toMatchObject({ outcomeUnknown: true });
  });

  it("ends one token or the seller's whole permission, signed with the application secret; without it, it refuses", async () => {
    const { oauth, calls } = setup(ok({ success: true }), "sq0csb-secret");
    await oauth.revoke("EAAA-access", false);
    await oauth.revoke("EAAA-access", true);
    expect(calls.map((c) => [c.url, c.auth, c.body])).toEqual([
      ["https://connect.squareupsandbox.com/oauth2/revoke", "Client sq0csb-secret", { client_id: "sandbox-sq0idb-APP", access_token: "EAAA-access", revoke_only_access_token: true }],
      ["https://connect.squareupsandbox.com/oauth2/revoke", "Client sq0csb-secret", { client_id: "sandbox-sq0idb-APP", access_token: "EAAA-access" }],
    ]);
    await expect(setup(ok({})).oauth.revoke("t", true)).rejects.toMatchObject({ kind: "UNSUPPORTED" });
  });
});
