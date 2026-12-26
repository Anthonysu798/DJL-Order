// The body of an upload route, read when the use case asks for it and not before (core asks only once it knows who is
// calling, that the store or order is theirs and that they are within their limits). A limit applied as middleware reads
// a body sent without a length up to that limit for anyone, signed in or not; this one reads nothing until then.
import { AppError } from "@maple/contracts";
import type { Context } from "hono";

/** Up to `maxBytes` of the request body; PAYLOAD_TOO_LARGE as soon as it is known to be longer. */
export async function readUpload(c: Context, maxBytes: number, tooLarge: string): Promise<Uint8Array> {
  const headers = c.req.raw.headers;
  // A stated length is the truth only without Transfer-Encoding (RFC 9112 §6.3): then the server reads that many bytes.
  if (!headers.has("transfer-encoding") && Number.parseInt(headers.get("content-length") ?? "0", 10) > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE", tooLarge);
  const body = c.req.raw.body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined); // the sender is told to stop; the rest is never taken
      throw new AppError("PAYLOAD_TOO_LARGE", tooLarge);
    }
    parts.push(value);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}
