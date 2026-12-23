// Outcome classes for a failed send (DECISIONS-LOG 2026-12-21). Neither Postmark nor Twilio offers an idempotency key,
// so the class says what we know: REJECTED = the provider refused this recipient/message (never retry); TRANSIENT =
// definitely not sent (rate limit, maintenance, bad credentials) — safe to retry; UNKNOWN = timeout or 5xx after the
// request left — it may have been sent; GONE = this browser no longer takes messages, forget its address. Messages carry
// status codes only: never the address, body or provider text.
export type NotifyErrorKind = "REJECTED" | "TRANSIENT" | "UNKNOWN" | "GONE";

export class NotifyProviderError extends Error {
  override readonly name = "NotifyProviderError";
  readonly kind: NotifyErrorKind;
  readonly provider: "postmark" | "twilio" | "webpush";
  readonly providerCode: string | null;
  constructor(kind: NotifyErrorKind, provider: "postmark" | "twilio" | "webpush", providerCode: string | null) {
    super(`${provider} send ${kind.toLowerCase()}${providerCode ? ` (${providerCode})` : ""}`);
    this.kind = kind;
    this.provider = provider;
    this.providerCode = providerCode;
  }
}

export async function postOrUnknown(provider: "postmark" | "twilio" | "webpush", run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch {
    throw new NotifyProviderError("UNKNOWN", provider, "network"); // timeout or connection reset: may have been sent
  }
}
