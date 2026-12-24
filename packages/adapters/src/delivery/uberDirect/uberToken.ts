// Uber access tokens (client_credentials, scope eats.deliveries), kept in memory. Tokens last 30 days and Uber allows
// 100 token requests an hour, so one is reused until shortly before it ends and only one request runs at a time.
// Docs: https://developer.uber.com/docs/deliveries/guides/authentication
import { createHash } from "node:crypto";
import { z } from "zod";
import { exchange, isOk, readReply, replyError, type CourierFetch } from "../courierHttp.ts";
import type { UberDirectCredentials } from "../types.ts";

const TOKEN_URL = "https://auth.uber.com/oauth/v2/token";
const TOKEN_TIMEOUT_MS = 3_000;
const MAX_EARLY_MS = 24 * 3_600_000;
const RETRY_REFRESH_MS = 60_000;
const MAX_ENTRIES = 1_000;

const tokenSchema = z.object({ access_token: z.string().regex(/^[\x21-\x7e]{1,8192}$/), expires_in: z.number().int().min(1).max(31_536_000) });

interface Entry { readonly token: string; readonly expiresAt: number; refreshAt: number }

export interface UberTokenCache {
  /** Throws REJECTED for bad keys and TRANSIENT otherwise, never UNKNOWN_OUTCOME: no delivery was asked for yet. */
  get(credentials: UberDirectCredentials): Promise<string>;
  /** Uber refused this token: the next call asks for a new one. */
  forget(credentials: UberDirectCredentials, token: string): void;
}

/** The secret is part of the key: knowing another restaurant's client id must not be enough to use its token. */
const keyOf = (c: UberDirectCredentials) => createHash("sha256").update(JSON.stringify([c.clientId, c.clientSecret])).digest("hex");

export function createUberTokenCache(fetchImpl: CourierFetch, now: () => Date): UberTokenCache {
  const entries = new Map<string, Entry>();
  const running = new Map<string, Promise<string>>();

  async function request(key: string, c: UberDirectCredentials): Promise<string> {
    const body = new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: "client_credentials", scope: "eats.deliveries" });
    // Its own time limit: several calls may be waiting for this one request.
    const reply = await exchange(fetchImpl, {
      method: "POST", url: TOKEN_URL, headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString(),
      effect: false, signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!isOk(reply)) throw replyError(reply, false);
    const { access_token: token, expires_in: seconds } = readReply(tokenSchema, reply, false);
    const at = now().getTime();
    const lifeMs = seconds * 1000;
    entries.delete(key);
    if (entries.size >= MAX_ENTRIES) for (const oldest of entries.keys()) { entries.delete(oldest); break; }
    entries.set(key, { token, expiresAt: at + lifeMs, refreshAt: at + lifeMs - Math.min(MAX_EARLY_MS, lifeMs / 5) });
    return token;
  }

  function refresh(key: string, c: UberDirectCredentials): Promise<string> {
    const current = running.get(key);
    if (current) return current;
    const next = request(key, c).finally(() => running.delete(key));
    running.set(key, next);
    return next;
  }

  return {
    async get(c) {
      const key = keyOf(c);
      const entry = entries.get(key);
      const at = now().getTime();
      if (!entry || at >= entry.expiresAt) return refresh(key, c);
      if (at < entry.refreshAt) return entry.token;
      try {
        return await refresh(key, c);
      } catch {
        entry.refreshAt = at + RETRY_REFRESH_MS; // the old token still works; ask again in a minute
        return entry.token;
      }
    },
    forget(c, token) {
      const key = keyOf(c);
      if (entries.get(key)?.token === token) entries.delete(key);
    },
  };
}
