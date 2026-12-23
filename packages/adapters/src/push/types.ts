// The push port (07 §7): one encrypted message to one browser. Implementations never log the address or the content.
export interface PushTarget {
  readonly endpoint: string;
  /** The browser's public key: 65 bytes, base64url. */
  readonly p256dh: string;
  /** The browser's 16-byte secret. */
  readonly auth: Uint8Array;
}
export interface PushMessage {
  readonly payload: string;
  /** Groups messages: a newer one replaces an older one the phone hasn't collected yet. At most 32 base64url characters. */
  readonly topic: string;
  readonly ttlSeconds: number;
}
export interface PushSender {
  /** Throws NotifyProviderError; kind GONE means the browser no longer wants messages and the address must be dropped. */
  send(target: PushTarget, message: PushMessage): Promise<{ readonly providerMessageId: string }>;
}
