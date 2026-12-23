// Sends one message through the browser's push service (RFC 8030). The address came from a browser, so it is checked
// against the known services again and redirects are refused. https://www.rfc-editor.org/rfc/rfc8030 (fetched 2026-12-22)
import { isPushServiceUrl } from "@maple/contracts";
import { NotifyProviderError, postOrUnknown } from "../notify/index.ts";
import { encryptPush } from "./encryptPush.ts";
import type { PushSender } from "./types.ts";
import { vapidHeader, vapidKey, type VapidConfig } from "./vapid.ts";

export interface WebPushOptions { readonly fetchImpl?: typeof fetch; readonly now?: () => Date; readonly timeoutMs?: number }

/** 404 and 410: the person turned it off or the browser is gone. Busy or broken: try once more. Anything else is final. */
function failure(status: number): NotifyProviderError {
  const code = `http_${status}`;
  if (status === 404 || status === 410) return new NotifyProviderError("GONE", "webpush", code);
  return new NotifyProviderError(status === 429 || status >= 500 ? "UNKNOWN" : "REJECTED", "webpush", code);
}

export function webPushSender(config: VapidConfig, options: WebPushOptions = {}): PushSender {
  const key = vapidKey(config);
  const now = options.now ?? (() => new Date());
  const call = options.fetchImpl ?? fetch;
  return {
    async send(target, message) {
      if (!isPushServiceUrl(target.endpoint)) throw new NotifyProviderError("GONE", "webpush", "unknown_service");
      let body: Buffer;
      try { body = encryptPush(target, Buffer.from(message.payload, "utf8")); } catch { throw new NotifyProviderError("REJECTED", "webpush", "bad_keys"); }
      const res = await postOrUnknown("webpush", () => call(target.endpoint, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(options.timeoutMs ?? 10_000), body: new Uint8Array(body),
        headers: {
          Authorization: vapidHeader(config, key, target.endpoint, now()), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
          TTL: String(message.ttlSeconds), Urgency: "high", Topic: message.topic,
        },
      }));
      await res.body?.cancel().catch(() => undefined);
      if (!res.ok) throw failure(res.status);
      return { providerMessageId: `push_${res.status}` }; // the service's own id is an address too: not kept
    },
  };
}
