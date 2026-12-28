// The notification port (specs/00 §6, 08 §6). Production providers (Postmark email, Twilio SMS) plug in behind this;
// local and CI use Mailpit for email and an in-memory recorder for SMS. Implementations never log `to` or `body`.
export type OutboundChannel = "EMAIL" | "SMS" | "VOICE";

export interface OutboundMessage {
  readonly channel: OutboundChannel;
  /** Email address or E.164 phone. PII: never log. */
  readonly to: string;
  readonly subject: string | null;
  readonly body: string;
  /** Which language a call is read in. */
  readonly locale?: string;
  /** Stable per message; providers that support it de-duplicate on it. */
  readonly idempotencyKey: string;
}

export interface NotificationSender {
  supports(channel: OutboundChannel): boolean;
  send(message: OutboundMessage): Promise<{ readonly providerMessageId: string }>;
}
