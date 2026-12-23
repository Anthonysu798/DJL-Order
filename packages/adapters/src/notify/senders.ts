// Local/CI notification senders. Mailpit (docker compose) receives email so nothing leaves the machine; SMS is
// shown there too until the Twilio adapter is configured (TODO(product): sender number and A2P/10DLC registration).
import { createHash } from "node:crypto";
import type { NotificationSender, OutboundChannel, OutboundMessage } from "./types.ts";

export function mailpitNotifier(baseUrl: string, fetchImpl: typeof fetch = fetch): NotificationSender {
  return {
    supports: (channel: OutboundChannel) => channel === "EMAIL",
    async send(m: OutboundMessage) {
      const res = await fetchImpl(new URL("/api/v1/send", baseUrl), {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ From: { Email: "no-reply@maple.test", Name: "DJL Order" }, To: [{ Email: m.to }], Subject: m.subject ?? "DJL Order", Text: m.body }),
      });
      if (!res.ok) throw new Error(`mailpit send failed: ${res.status}`);
      const body = (await res.json().catch(() => ({}))) as { ID?: string };
      return { providerMessageId: body.ID ?? `mailpit_${m.idempotencyKey.slice(0, 24)}` };
    },
  };
}

/** Local/CI texts, readable in Mailpit as mail to sms-<last 4 digits>@phone.maple.test, so codes can be tried by hand. */
export function mailpitSmsNotifier(baseUrl: string, fetchImpl: typeof fetch = fetch): NotificationSender {
  const mail = mailpitNotifier(baseUrl, fetchImpl);
  return {
    supports: (channel: OutboundChannel) => channel === "SMS",
    send: (m: OutboundMessage) => mail.send({ ...m, channel: "EMAIL", to: `sms-${m.to.slice(-4)}@phone.maple.test`, subject: "Text message" }),
  };
}

/** Records messages in memory (tests, local SMS). Exposes only what a test needs; nothing is printed. */
export class MemoryNotifier implements NotificationSender {
  readonly sent: OutboundMessage[] = [];
  readonly #channels: ReadonlySet<OutboundChannel>;
  constructor(channels: readonly OutboundChannel[] = ["EMAIL", "SMS"]) {
    this.#channels = new Set(channels);
  }
  supports(channel: OutboundChannel): boolean {
    return this.#channels.has(channel);
  }
  async send(m: OutboundMessage) {
    if (!this.sent.some((s) => s.idempotencyKey === m.idempotencyKey)) this.sent.push(m);
    return { providerMessageId: `mem_${createHash("sha256").update(m.idempotencyKey).digest("hex").slice(0, 16)}` };
  }
}

/** Sends each channel through the first sender that supports it. */
export function routingNotifier(senders: readonly NotificationSender[]): NotificationSender {
  const pick = (channel: OutboundChannel) => senders.find((s) => s.supports(channel));
  return {
    supports: (channel) => pick(channel) !== undefined,
    async send(m) {
      const sender = pick(m.channel);
      if (!sender) throw new Error(`no sender for ${m.channel}`);
      return sender.send(m);
    },
  };
}
