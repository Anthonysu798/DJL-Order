// The owner's side of "Connect Square" for tests: a page that hands out one-time codes bound to the PKCE challenge, and
// single-use refresh tokens, as Square does.
import { createHash } from "node:crypto";
import { PosAdapterError } from "../posAdapterError.ts";
import type { PosOAuth, PosTokens } from "../types.ts";

const DAY_MS = 86_400_000;

export class MockPosOAuth implements PosOAuth {
  /** Access tokens that work. MockPosAdapter checks against it when given one. */
  readonly live = new Set<string>();
  readonly revoked: Array<{ readonly accessToken: string; readonly wholeSeller: boolean }> = [];
  /** Makes the next refresh fail: UNKNOWN = Square may have used the token, REJECTED = it is no longer good. */
  failRefresh: "UNKNOWN" | "REJECTED" | null = null;
  readonly #clock: { now(): Date };
  readonly #challenges = new Map<string, string>();
  readonly #codes = new Map<string, { challenge: string; merchant: string }>();
  readonly #refresh = new Map<string, string>();
  #n = 0;

  constructor(options: { readonly clock: { now(): Date } }) {
    this.#clock = options.clock;
  }

  authorizeUrl(i: { state: string; codeChallenge: string; french: boolean }): string {
    this.#challenges.set(i.state, i.codeChallenge);
    return `https://mock-pos.maple.test/oauth2/authorize?state=${encodeURIComponent(i.state)}&code_challenge=${i.codeChallenge}`;
  }

  /** The seller taps Allow. Returns the code Square would put on the way back. */
  approve(state: string, merchant = "SYNTH_MERCHANT"): string {
    const challenge = this.#challenges.get(state);
    if (!challenge) throw new Error("no such authorization");
    const code = `mock_code_${++this.#n}`;
    this.#codes.set(code, { challenge, merchant });
    return code;
  }

  async exchangeCode(code: string, codeVerifier: string): Promise<PosTokens> {
    const known = this.#codes.get(code);
    this.#codes.delete(code);
    if (!known || createHash("sha256").update(codeVerifier).digest("base64url") !== known.challenge) throw new PosAdapterError("REJECTED", "Mock code refused", { httpStatus: 400 });
    return this.#issue(known.merchant);
  }

  async refresh(refreshToken: string): Promise<PosTokens> {
    const merchant = this.#refresh.get(refreshToken);
    const fail = this.failRefresh;
    this.failRefresh = null;
    if (fail === "UNKNOWN") throw new PosAdapterError("TIMEOUT", "Mock refresh timed out", { outcomeUnknown: true });
    if (!merchant || fail === "REJECTED") throw new PosAdapterError("UNAUTHORIZED", "Mock refresh refused", { httpStatus: 401 });
    this.#refresh.delete(refreshToken);
    return this.#issue(merchant);
  }

  async revoke(accessToken: string, wholeSeller: boolean): Promise<void> {
    this.revoked.push({ accessToken, wholeSeller });
    if (wholeSeller) this.live.clear();
    else this.live.delete(accessToken);
  }

  #issue(merchant: string): PosTokens {
    const n = ++this.#n;
    const accessToken = `mock_access_${n}`;
    this.live.add(accessToken);
    this.#refresh.set(`mock_refresh_${n}`, merchant);
    return { accessToken, refreshToken: `mock_refresh_${n}`, expiresAt: new Date(this.#clock.now().getTime() + 30 * DAY_MS), externalMerchantId: merchant };
  }
}
