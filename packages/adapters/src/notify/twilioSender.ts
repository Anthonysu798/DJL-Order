// SMS through Twilio Programmable Messaging (specs/08 §6). HTTP Basic with an API key (SK…) and secret, never the
// account auth token; sends through a Messaging Service (A2P 10DLC / toll-free registration lives there). Link
// shortening stays off (default) so tracking links keep their #t= fragment intact.
// Docs (fetched 2026-12-21): https://www.twilio.com/docs/messaging/api/message-resource · https://www.twilio.com/docs/usage/requests-to-twilio
import { NotifyProviderError, postOrUnknown } from "./notifyError.ts";
import type { NotificationSender, OutboundChannel, OutboundMessage } from "./types.ts";

export interface TwilioConfig {
  readonly accountSid: string;
  readonly apiKeySid: string;
  readonly apiKeySecret: string;
  readonly messagingServiceSid: string;
  readonly timeoutMs?: number;
}

const SMS_MAX = 1600; // Twilio Body limit (characters); templates stay far below it (review L8)

/** Only errors about this number are final: invalid To (21211), opted out (21610), not SMS-capable (21614). Every other
 *  400 is our setup (Messaging Service, sender, geo permissions…): TRANSIENT, so notices wait for ops (review M4). */
const RECIPIENT_CODES = new Set([21211, 21610, 21614]);

function classify(status: number, code: unknown): NotifyProviderError {
  const c = typeof code === "number" ? String(code) : `http_${status}`;
  if (typeof code === "number" && RECIPIENT_CODES.has(code)) return new NotifyProviderError("REJECTED", "twilio", c);
  if (status >= 500) return new NotifyProviderError("UNKNOWN", "twilio", c);
  return new NotifyProviderError("TRANSIENT", "twilio", c); // account/config errors, 429 rate
}

export function twilioNotifier(config: TwilioConfig, fetchImpl: typeof fetch = fetch): NotificationSender {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;
  const auth = `Basic ${Buffer.from(`${config.apiKeySid}:${config.apiKeySecret}`).toString("base64")}`;
  return {
    supports: (channel: OutboundChannel) => channel === "SMS",
    async send(m: OutboundMessage) {
      if (!/^\+[1-9]\d{6,14}$/.test(m.to)) throw new NotifyProviderError("REJECTED", "twilio", "not_e164");
      // Never cut a message (a cut can break the tracking link): an over-long body is a template bug, refused visibly.
      if ([...m.body].length > SMS_MAX) throw new NotifyProviderError("REJECTED", "twilio", "body_too_long");
      const form = new URLSearchParams({ To: m.to, MessagingServiceSid: config.messagingServiceSid, Body: m.body });
      const res = await postOrUnknown("twilio", () => fetchImpl(url, {
        method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        signal: AbortSignal.timeout(config.timeoutMs ?? 15_000), body: form.toString(),
      }));
      const body = (await res.json().catch(() => ({}))) as { sid?: unknown; code?: unknown };
      if (!res.ok) throw classify(res.status, body.code);
      if (typeof body.sid !== "string") throw new NotifyProviderError("UNKNOWN", "twilio", "no_sid");
      return { providerMessageId: body.sid };
    },
  };
}
