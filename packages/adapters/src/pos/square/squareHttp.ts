// Minimal Square REST client on global fetch (no SDK dependency). One request = one attempt; retries are the
// worker's decision (02 §10.7). Errors carry HTTP status + Square error codes only — never the token, never the
// response `detail` text (it can echo request values such as names).
// Base URLs and Square-Version: https://github.com/square/square-nodejs-sdk/blob/master/src/environments.ts and
// src/BaseClient.ts (SDK 47.0.0 pins "2026-12-16"); https://developer.squareup.com/docs/build-basics/versioning-overview
import { PosAdapterError } from "../posAdapterError.ts";
import { readLimited, ResponseTooLarge } from "../readLimited.ts";

export const SQUARE_VERSION = "2026-12-16";
export const SQUARE_BASE_URLS = {
  sandbox: "https://connect.squareupsandbox.com",
  production: "https://connect.squareup.com",
} as const;
export type SquareEnvironment = keyof typeof SQUARE_BASE_URLS;
export const DEFAULT_TIMEOUT_MS = 3_000; // 02 §11: read timeout 3 s per request

/** A catalog page holds up to 1,000 objects with long descriptions: a few MB at most. */
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface SquareHttpConfig {
  readonly environment: SquareEnvironment;
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
  readonly squareVersion?: string;
  readonly maxBytes?: number;
}

export interface SquareRequest {
  readonly method: "GET" | "POST" | "PUT";
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** True for requests that can change state at Square: failures after send become `outcomeUnknown`. */
  readonly mutating: boolean;
  /** RevokeToken signs in with the application secret ("Client <secret>") instead of a seller's token. */
  readonly clientSecret?: string;
}

export interface SquareHttp {
  /** `accessToken` null: an OAuth call, which carries no seller token. */
  request<T>(accessToken: string | null, req: SquareRequest): Promise<T>;
}

/** Square's codes are words in capitals. Anything else is not a code and could be what we sent, a key included (RT-071). */
const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

function errorCodes(text: string): string[] {
  try {
    const parsed = JSON.parse(text) as { errors?: Array<{ code?: unknown }> };
    return (parsed.errors ?? []).map((e) => (typeof e.code === "string" && ERROR_CODE.test(e.code) ? e.code : "UNKNOWN")).slice(0, 10);
  } catch {
    return [];
  }
}

function retryAfterMs(header: string | null): number | null {
  if (!header || !/^\d{1,6}$/.test(header.trim())) return null;
  return Number(header.trim()) * 1000;
}

function statusError(res: Response, text: string, req: SquareRequest): PosAdapterError {
  const init = { httpStatus: res.status, providerCodes: errorCodes(text) };
  const label = `Square ${req.method} ${req.path} → HTTP ${res.status}`;
  if (res.status === 429) return new PosAdapterError("RATE_LIMITED", label, { ...init, retryAfterMs: retryAfterMs(res.headers.get("retry-after")) });
  if (res.status === 401 || res.status === 403) return new PosAdapterError("UNAUTHORIZED", label, init);
  if (res.status === 408 || res.status >= 500) return new PosAdapterError("UNAVAILABLE", label, { ...init, outcomeUnknown: req.mutating });
  return new PosAdapterError("REJECTED", label, init);
}

function buildUrl(base: string, req: SquareRequest): string {
  const url = new URL(req.path, base);
  if (url.origin !== base) throw new PosAdapterError("REJECTED", "Square path points to another host"); // SEC-041: the token goes to Square only
  for (const [k, v] of Object.entries(req.query ?? {})) url.searchParams.set(k, v);
  return url.toString();
}

function authorization(accessToken: string | null, clientSecret: string | undefined): { authorization?: string } {
  if (clientSecret !== undefined) return { authorization: `Client ${clientSecret}` };
  return accessToken === null ? {} : { authorization: `Bearer ${accessToken}` };
}

export function createSquareHttp(config: SquareHttpConfig): SquareHttp {
  const doFetch: FetchLike = config.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const base = SQUARE_BASE_URLS[config.environment];
  const version = config.squareVersion ?? SQUARE_VERSION;

  async function request<T>(accessToken: string | null, req: SquareRequest): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const label = `Square ${req.method} ${req.path}`;
    try {
      const res = await doFetch(buildUrl(base, req), {
        method: req.method,
        redirect: "error", // it would carry the seller's token to another address
        headers: {
          ...authorization(accessToken, req.clientSecret),
          "square-version": version,
          accept: "application/json",
          ...(req.body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: controller.signal,
      });
      const text = await readLimited(res, config.maxBytes ?? MAX_RESPONSE_BYTES);
      if (!res.ok) throw statusError(res, text, req);
      try {
        return (text === "" ? {} : JSON.parse(text)) as T;
      } catch {
        throw new PosAdapterError("UNAVAILABLE", `${label} → unreadable response`, { httpStatus: res.status, outcomeUnknown: req.mutating });
      }
    } catch (err) {
      if (err instanceof PosAdapterError) throw err;
      if (err instanceof ResponseTooLarge) throw new PosAdapterError("UNAVAILABLE", `${label} → answer too large`, { outcomeUnknown: req.mutating });
      if (controller.signal.aborted) throw new PosAdapterError("TIMEOUT", `${label} timed out after ${timeoutMs} ms`, { outcomeUnknown: req.mutating });
      throw new PosAdapterError("UNAVAILABLE", `${label} network error`, { outcomeUnknown: req.mutating });
    } finally {
      clearTimeout(timer);
    }
  }

  return { request };
}
