// Browser-side API calls (same origin via the /v1 rewrite). Writes carry the CSRF double-submit token and an
// Idempotency-Key (specs/08 §10). Failures surface as ApiFailure with the server's error code.
import { CSRF_COOKIE } from "./apiOrigin.ts";

export class ApiFailure extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown>;
  /** The API's request id, shown to customers as a support code (never contains PII). */
  readonly requestId: string | null;
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}, requestId: string | null = null) {
    super(message);
    this.name = "ApiFailure";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

interface ErrorBody { readonly request_id?: string; readonly error?: { readonly code: string; readonly message: string; readonly details?: Record<string, unknown> } }

export function failureOf(status: number, body: unknown): ApiFailure {
  const b = body as ErrorBody | null;
  return new ApiFailure(status, b?.error?.code ?? "INTERNAL", b?.error?.message ?? "Request failed", b?.error?.details, b?.request_id ?? null);
}

function readCookie(name: string): string {
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : "";
}

/** A request without an answer by now counts as a lost connection: a sheet that waits for it must not stay locked. */
const GIVE_UP_MS = 30_000;

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** `extra` may carry a caller-held Idempotency-Key so a retried publish replays instead of repeating, and other
 * request headers (e.g. `X-Tracking-Token`, which must never travel in a URL). */
export async function apiCall<T>(method: Method, path: `/v1/${string}`, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const { "Idempotency-Key": idempotencyKey, ...more } = extra;
  const headers: Record<string, string> = { ...more, Accept: "application/json" };
  if (method !== "GET") {
    headers["X-CSRF-Token"] = readCookie(CSRF_COOKIE);
    headers["Idempotency-Key"] = idempotencyKey ?? crypto.randomUUID();
  }
  const file = body instanceof Blob; // sent as it is, not as JSON
  if (body !== undefined) headers["Content-Type"] = file ? "application/octet-stream" : "application/json";
  let res: Response;
  try {
    res = await fetch(path, { method, headers, credentials: "same-origin", body: body === undefined ? undefined : file ? body : JSON.stringify(body), ...(file ? {} : { signal: AbortSignal.timeout(GIVE_UP_MS) }) });
  } catch {
    throw new ApiFailure(0, "OFFLINE", "Network unavailable");
  }
  if (res.status === 204) return undefined as T;
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw failureOf(res.status, json);
  return json as T;
}
