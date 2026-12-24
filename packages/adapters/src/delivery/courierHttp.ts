// One HTTP exchange with a courier company: a time limit, a size limit, no redirects, no retries. What a failure means
// depends on whether the request could have changed anything (`effect`): a lost create may have booked a courier
// (UNKNOWN_OUTCOME), a lost read has not (TRANSIENT). Errors carry a short code only, never the provider's text.
import type { z } from "zod";
import { DeliveryAdapterError } from "./types.ts";

export type CourierFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface CourierHttpOptions {
  readonly fetch?: CourierFetch;
  readonly now?: () => Date;
  /** For one adapter call including the token. Core gives up at 8 s (providerTimeout.ts), so this stays below it. */
  readonly timeoutMs?: number;
}

/** The only addresses a courier's keys and a customer's address may go to (SEC-041). */
const COURIER_ORIGINS: ReadonlySet<string> = new Set(["https://api.uber.com", "https://auth.uber.com", "https://openapi.doordash.com"]);

/** The one place that calls out to a courier company. Any other host is refused before anything is sent. */
export const courierFetch: CourierFetch = async (input, init) => {
  if (!COURIER_ORIGINS.has(new URL(input).origin)) throw new DeliveryAdapterError("REJECTED", "address_not_allowed");
  return fetch(input, init);
};

export const CALL_TIMEOUT_MS = 7_000;
const MAX_BYTES = 256 * 1024;

export interface CourierExchange {
  readonly method: "GET" | "POST" | "PUT";
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly effect: boolean;
  readonly signal: AbortSignal;
  readonly maxBytes?: number;
}

export interface CourierReply {
  readonly status: number;
  /** undefined = no readable JSON. */
  readonly json: unknown;
}

export const isOk = (reply: CourierReply): boolean => reply.status >= 200 && reply.status < 300;

const lost = (effect: boolean, code: string) => new DeliveryAdapterError(effect ? "UNKNOWN_OUTCOME" : "TRANSIENT", code);

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new RangeError("response too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function exchange(fetchImpl: CourierFetch, req: CourierExchange): Promise<CourierReply> {
  if (req.signal.aborted) throw new DeliveryAdapterError("TRANSIENT", "not_sent"); // time ran out before this request
  let res: Response;
  try {
    // A redirect would carry the credentials to another address: never followed, handled as a failure below.
    res = await fetchImpl(req.url, { method: req.method, headers: { accept: "application/json", ...req.headers }, body: req.body, signal: req.signal, redirect: "manual" });
  } catch {
    throw lost(req.effect, req.signal.aborted ? "timeout" : "network_error");
  }
  try {
    return { status: res.status, json: parseJson(await readLimited(res, req.maxBytes ?? MAX_BYTES)) };
  } catch (error) {
    if (res.status >= 400 && res.status < 500) return { status: res.status, json: undefined }; // the refusal itself is clear
    throw lost(req.effect, error instanceof RangeError ? "response_too_large" : req.signal.aborted ? "timeout" : "network_error");
  }
}

/** The provider's machine code when it looks like one (`invalid_params`), else the HTTP status. Never its message. */
export function replyCode(reply: CourierReply): string {
  const body = typeof reply.json === "object" && reply.json !== null ? (reply.json as Record<string, unknown>) : {};
  const code = body["code"] ?? body["error"];
  return typeof code === "string" && /^[a-z][a-z_]{1,63}$/.test(code) ? code : `http_${reply.status}`;
}

/** `ambiguous`: codes the provider sends with a 4xx although the request may have worked. */
export function replyError(reply: CourierReply, effect: boolean, ambiguous: ReadonlySet<string> = new Set()): DeliveryAdapterError {
  const code = replyCode(reply);
  if (reply.status === 429) return new DeliveryAdapterError("TRANSIENT", code);
  if (reply.status < 400 || reply.status === 408 || reply.status >= 500 || ambiguous.has(code)) return lost(effect, code);
  return new DeliveryAdapterError("REJECTED", code);
}

/** Checks a success body. After a create, an answer we cannot read may still mean a booked courier. */
export function readReply<T>(schema: z.ZodType<T>, reply: CourierReply, effect: boolean): T {
  const parsed = schema.safeParse(reply.json);
  if (!parsed.success) throw lost(effect, "unreadable_response"); // no zod details: they can quote the body
  return parsed.data;
}

/** A refused lookup (bad key, blocked account) says nothing about the delivery. Were it REJECTED, core would call the
 *  attempt failed and a second courier could be booked. */
export async function asLookup<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DeliveryAdapterError && error.kind === "REJECTED") throw new DeliveryAdapterError("UNKNOWN_OUTCOME", error.providerCode);
    throw error;
  }
}
