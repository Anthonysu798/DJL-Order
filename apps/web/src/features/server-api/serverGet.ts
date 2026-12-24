// Server-side API reads for React Server Components: forwards the session cookie and what the caller adds, never caches.
import { cookies, headers as incoming } from "next/headers";
import { API_ORIGIN, SESSION_COOKIE } from "../api/index.ts";
import { visitorHeaders } from "../visitor-address/index.ts";

export type ServerResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

/** `headers`: another proof for this one read, sent beside the session (a checkout's cookie, a tracking token). */
interface Extra { readonly headers?: Readonly<Record<string, string>>; readonly timeoutMs?: number }

export async function serverGet<T>(path: `/v1/${string}`, extra: Extra = {}): Promise<ServerResult<T>> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE)?.value;
  const { cookie: added, ...own } = extra.headers ?? {};
  const headers = { ...own, ...visitorHeaders(await incoming()) };
  const cookie = [session ? `${SESSION_COOKIE}=${session}` : null, added].filter(Boolean).join("; ");
  const res = await fetch(`${API_ORIGIN}${path}`, {
    headers: cookie ? { ...headers, cookie } : headers,
    cache: "no-store",
    signal: AbortSignal.timeout(extra.timeoutMs ?? 5000),
  });
  if (res.ok) return { ok: true, data: (await res.json()) as T };
  const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  return { ok: false, status: res.status, code: body?.error?.code ?? "INTERNAL" };
}
