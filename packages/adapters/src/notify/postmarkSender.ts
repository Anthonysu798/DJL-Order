// Transactional email through Postmark (specs/08 §6). Text only, open and link tracking off (no tracking pixels or
// rewritten links in receipts), transactional stream. The server token never leaves this closure.
// Docs (fetched 2026-12-21): https://postmarkapp.com/developer/api/email-api · https://postmarkapp.com/developer/api/overview
import { NotifyProviderError, postOrUnknown } from "./notifyError.ts";
import type { NotificationSender, OutboundChannel, OutboundMessage } from "./types.ts";

export interface PostmarkConfig {
  readonly serverToken: string;
  /** Confirmed Sender Signature, e.g. `DJL Order <orders@maple.example>`. */
  readonly from: string;
  readonly messageStream: string;
  readonly timeoutMs?: number;
}

/** Only codes about this recipient are final. Postmark answers 422 for every API error code, including account-wide
 *  ones (405 out of credits, 412 pending approval…): those are TRANSIENT so the notice waits for ops (review M4). */
const RECIPIENT_CODES = new Set([300, 406]); // invalid email request (bad To), inactive recipient (bounced/unsubscribed)

function classify(status: number, errorCode: number | null): NotifyProviderError {
  const code = errorCode === null ? `http_${status}` : String(errorCode);
  if (errorCode !== null && RECIPIENT_CODES.has(errorCode)) return new NotifyProviderError("REJECTED", "postmark", code);
  if (status >= 500 && status !== 503) return new NotifyProviderError("UNKNOWN", "postmark", code);
  return new NotifyProviderError("TRANSIENT", "postmark", code); // account/config errors, 429 rate, 503 maintenance
}

export function postmarkNotifier(config: PostmarkConfig, fetchImpl: typeof fetch = fetch): NotificationSender {
  return {
    supports: (channel: OutboundChannel) => channel === "EMAIL",
    async send(m: OutboundMessage) {
      const res = await postOrUnknown("postmark", () => fetchImpl("https://api.postmarkapp.com/email", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": config.serverToken },
        signal: AbortSignal.timeout(config.timeoutMs ?? 15_000),
        body: JSON.stringify({
          From: config.from, To: m.to, Subject: m.subject ?? "DJL Order", TextBody: m.body, MessageStream: config.messageStream,
          TrackOpens: false, TrackLinks: "None",
        }),
      }));
      const body = (await res.json().catch(() => ({}))) as { MessageID?: unknown; ErrorCode?: unknown };
      const errorCode = typeof body.ErrorCode === "number" ? body.ErrorCode : null;
      if (!res.ok || (errorCode !== null && errorCode !== 0)) throw classify(res.status, errorCode);
      if (typeof body.MessageID !== "string") throw new NotifyProviderError("UNKNOWN", "postmark", "no_message_id");
      return { providerMessageId: body.MessageID };
    },
  };
}
