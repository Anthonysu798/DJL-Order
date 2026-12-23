// Turning order updates on and off in this browser (07 §7). Asked for by a tap only; nothing is asked on page load. The
// browser gives us an address for its push service, and the API keeps it for this one order.
// https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe (fetched 2026-12-22)
import type { PushSubscribeBody } from "@maple/contracts";

const keyFor = (orderId: string) => `maple.updates.${orderId}`;

/** Only this device knows whether it follows the order; the API never says who does. */
export const updatesOn = (orderId: string): boolean => { try { return window.localStorage.getItem(keyFor(orderId)) === "1"; } catch { return false; } };
export function rememberUpdates(orderId: string, on: boolean): void {
  try { if (on) window.localStorage.setItem(keyFor(orderId), "1"); else window.localStorage.removeItem(keyFor(orderId)); } catch { /* storage off: the card starts at "off" next time */ }
}

export const canNotify = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** "Blocked": the person said no, now or earlier, and only the browser's settings can change that. */
export class NotificationsBlocked extends Error {}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscribe(push: PushManager, publicKey: string): Promise<PushSubscription> {
  const options = { userVisibleOnly: true, applicationServerKey: bytes(publicKey) };
  try {
    return await push.subscribe(options);
  } catch (error) {
    // Signed up earlier with another key of ours: the browser wants that one ended first.
    const old = error instanceof DOMException && error.name === "InvalidStateError" ? await push.getSubscription() : null;
    if (!old) throw error;
    await old.unsubscribe();
    return push.subscribe(options);
  }
}

/** Must run straight from a tap: browsers ignore the question otherwise. */
export async function signUpThisBrowser(publicKey: string): Promise<PushSubscribeBody> {
  if ((await Notification.requestPermission()) !== "granted") throw new NotificationsBlocked();
  const { pushManager } = await navigator.serviceWorker.ready;
  const { endpoint, keys } = (await subscribe(pushManager, publicKey)).toJSON();
  const { p256dh, auth } = keys ?? {};
  if (!endpoint || !p256dh || !auth) throw new Error("the browser gave no push address");
  return { endpoint, keys: { p256dh, auth } };
}

export async function addressOfThisBrowser(): Promise<string | null> {
  return (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.endpoint ?? null;
}
