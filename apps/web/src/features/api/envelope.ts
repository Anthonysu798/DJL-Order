// Success bodies from newer routes arrive as `{ request_id, data }` (specs/00 §5 step 7); older routes return the
// bare body. apiData unwraps either, so callers always get the payload.
import { apiCall } from "./clientApi.ts";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export function unwrapEnvelope<T>(body: unknown): T {
  if (body !== null && typeof body === "object" && "data" in body && "request_id" in body) return (body as { data: T }).data;
  return body as T;
}

/** apiCall + envelope unwrapping. `idempotencyKey` lets a retried action replay instead of repeating (AGENTS §5);
 * `headers` carries request-scoped capabilities such as `X-Tracking-Token`. */
export async function apiData<T>(
  method: Method, path: `/v1/${string}`, body?: unknown, idempotencyKey?: string, headers: Record<string, string> = {},
): Promise<T> {
  const raw = await apiCall<unknown>(method, path, body, idempotencyKey ? { ...headers, "Idempotency-Key": idempotencyKey } : headers);
  return unwrapEnvelope<T>(raw);
}
