// Minimal Deliverect REST client on global fetch. One request = one attempt, except that a refused token is replaced and
// the request sent once more, as their docs ask. The keys are DJL Order's own (client credentials), one pair for every
// restaurant; a restaurant is named by its channel link in the address. Errors carry the HTTP status and nothing else.
// Docs: https://developers.deliverect.com/reference/access-token (audience = the API address, 401 → new token, retry once)
//       https://developers.deliverect.com/reference/rate-limiting-policy (429 may carry Retry-After; don't read the body)
import { z } from "zod";
import { PosAdapterError } from "../posAdapterError.ts";
import { readLimited } from "../readLimited.ts";
import type { FetchLike } from "../square/squareHttp.ts";

export const DELIVERECT_BASE_URLS = { staging: "https://api.staging.deliverect.com", production: "https://api.deliverect.com" } as const;
export type DeliverectEnvironment = keyof typeof DELIVERECT_BASE_URLS;

export interface DeliverectHttpConfig {
  readonly environment: DeliverectEnvironment;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly clock: { now(): Date };
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
}

export interface DeliverectHttp {
  /** Throws UNAVAILABLE when Deliverect doesn't give us a token: our own problem, never a restaurant's. */
  checkKeys(): Promise<void>;
  post(path: string, body: unknown): Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 5_000;
const EARLY_MS = 60_000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const Token = z.object({ access_token: z.string().regex(/^[\x21-\x7e]{1,8192}$/), expires_in: z.number().int().min(1).max(31_536_000) });

const retryAfterMs = (header: string | null): number | null => (header && /^\d{1,6}$/.test(header.trim()) ? Number(header.trim()) * 1000 : null);

export function createDeliverectHttp(config: DeliverectHttpConfig): DeliverectHttp {
  const doFetch: FetchLike = config.fetch ?? ((input, init) => fetch(input, init));
  const base = DELIVERECT_BASE_URLS[config.environment];
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let kept: { readonly token: string; readonly until: number } | null = null;
  let running: Promise<string> | null = null;

  async function exchange(path: string, headers: Record<string, string>, body: unknown, mutating: boolean): Promise<{ readonly res: Response; readonly text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = new URL(path, base);
      if (url.origin !== base) throw new PosAdapterError("REJECTED", "Deliverect path points to another host"); // SEC-041: our keys go to Deliverect only
      const res = await doFetch(url.toString(), {
        method: "POST", redirect: "error", headers: { accept: "application/json", "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: controller.signal,
      });
      return { res, text: await readLimited(res, MAX_RESPONSE_BYTES) };
    } catch (error) {
      if (error instanceof PosAdapterError) throw error;
      if (controller.signal.aborted) throw new PosAdapterError("TIMEOUT", `Deliverect timed out after ${timeoutMs} ms`, { outcomeUnknown: mutating });
      throw new PosAdapterError("UNAVAILABLE", "Deliverect network error", { outcomeUnknown: mutating });
    } finally {
      clearTimeout(timer);
    }
  }

  async function askToken(): Promise<string> {
    const { res, text } = await exchange("/oauth/token", {}, { client_id: config.clientId, client_secret: config.clientSecret, audience: base, grant_type: "client_credentials" }, false);
    if (!res.ok) throw new PosAdapterError("UNAVAILABLE", `Deliverect gave us no token → HTTP ${res.status}`, { httpStatus: res.status, providerCodes: ["OUR_KEYS"] });
    let parsed;
    try { parsed = Token.safeParse(JSON.parse(text)); } catch { parsed = null; }
    if (!parsed?.success) throw new PosAdapterError("UNAVAILABLE", "Deliverect's token answer is unreadable", { httpStatus: res.status, providerCodes: ["OUR_KEYS"] });
    kept = { token: parsed.data.access_token, until: config.clock.now().getTime() + parsed.data.expires_in * 1000 - EARLY_MS };
    return kept.token;
  }

  /** One request at a time, whoever is waiting. */
  async function token(): Promise<string> {
    if (kept && config.clock.now().getTime() < kept.until) return kept.token;
    running ??= askToken().finally(() => { running = null; });
    return running;
  }

  function refusal(res: Response): PosAdapterError {
    const init = { httpStatus: res.status };
    const label = `Deliverect → HTTP ${res.status}`;
    if (res.status === 429) return new PosAdapterError("RATE_LIMITED", label, { ...init, retryAfterMs: retryAfterMs(res.headers.get("retry-after")) });
    // 401 with a new token: our keys. 403: this channel link isn't open to us (any more).
    if (res.status === 401) return new PosAdapterError("UNAVAILABLE", label, { ...init, providerCodes: ["OUR_KEYS"] });
    if (res.status === 403) return new PosAdapterError("UNAUTHORIZED", label, init);
    if (res.status === 408 || res.status >= 500) return new PosAdapterError("UNAVAILABLE", label, { ...init, outcomeUnknown: true });
    return new PosAdapterError("REJECTED", label, init);
  }

  async function post(path: string, body: unknown): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const bearer = await token();
      const { res } = await exchange(path, { authorization: `Bearer ${bearer}` }, body, true);
      if (res.ok) return;
      if (res.status !== 401 || attempt > 1) throw refusal(res);
      if (kept?.token === bearer) kept = null; // refused before anything was done: safe to send again
    }
  }

  return { post, checkKeys: async () => { await token(); } };
}
