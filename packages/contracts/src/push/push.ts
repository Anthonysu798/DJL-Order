// Web Push for one order (07 §7). A browser hands us an address at its push service and two keys; we may only ever call
// the push services browsers really use, or a stranger could point our worker at any host (AGENTS §5 Untrusted input).
import { z } from "zod";

const EXACT_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);
const HOST_ENDINGS = [".push.apple.com", ".notify.windows.com"] as const;

/** The host must be followed by "/" at once, so there is no room for a port, a user name or another host. */
const SHAPE = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/[\x21-\x7e]*$/;

/** https at a known push service. Checked when saved and again before a send. */
export function isPushServiceUrl(endpoint: string): boolean {
  const host = SHAPE.exec(endpoint)?.[1];
  return host !== undefined && (EXACT_HOSTS.has(host) || HOST_ENDINGS.some((end) => host.endsWith(end)));
}

const Endpoint = z.string().min(20).max(1_000);
export const PushSubscribeBody = z.strictObject({
  endpoint: Endpoint,
  keys: z.strictObject({
    /** An uncompressed P-256 point: 65 bytes, base64url. */
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    /** 16 random bytes, base64url. */
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
export type PushSubscribeBody = z.infer<typeof PushSubscribeBody>;
export const PushUnsubscribeBody = z.strictObject({ endpoint: Endpoint });
export type PushUnsubscribeBody = z.infer<typeof PushUnsubscribeBody>;
/** null: updates can't be offered right now (switched off, or no key set up). */
export const PushOffer = z.strictObject({ public_key: z.string().max(100).nullable() });
export type PushOffer = z.infer<typeof PushOffer>;
