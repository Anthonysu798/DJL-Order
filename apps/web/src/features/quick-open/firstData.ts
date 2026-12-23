// What the server can already draw: the checkout or order this browser has proved it may see. Null = draw the empty page
// and let the browser open it as usual. A slow or failing API must not hold the page up, so it gets little time.
import type { CheckoutReview, TrackedOrderStatus } from "@maple/contracts";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "../api/index.ts";
import { serverGet } from "../server-api/index.ts";

const PATIENCE_MS = 1_500;
/** Set by the API (routes/checkouts.ts, httpOnly) and by public/quick-open.js (one minute). */
const cookieFor = (kind: "chk" | "trk", id: string): string => `maple_${kind}_${id.replaceAll("-", "")}`;

async function read<T>(path: `/v1/${string}`, headers: Record<string, string>): Promise<T | null> {
  const r = await serverGet<T>(path, { headers, timeoutMs: PATIENCE_MS }).catch(() => null);
  return r?.ok ? r.data : null;
}

export async function firstReview(id: string): Promise<CheckoutReview | null> {
  const name = cookieFor("chk", id);
  const value = (await cookies()).get(name)?.value;
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? read(`/v1/checkouts/${id}`, { cookie: `${name}=${value}` }) : null;
}

/** `tried`: the reload already happened, so it must not happen again. */
export async function firstOrder(id: string): Promise<{ order: TrackedOrderStatus | null; tried: boolean }> {
  const jar = await cookies();
  const token = jar.get(cookieFor("trk", id))?.value;
  if (token && /^[A-Za-z0-9._-]{16,100}$/.test(token)) return { order: await read(`/v1/orders/${id}/track`, { "X-Tracking-Token": token }), tried: true };
  return { order: jar.has(SESSION_COOKIE) ? await read(`/v1/orders/${id}/track`, {}) : null, tried: false };
}
