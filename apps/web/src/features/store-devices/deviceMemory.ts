// What this browser remembers about itself for one store: its device id and whether someone is on shift.
const key = (kind: "device" | "shift", storeId: string) => `maple.${kind}.${storeId}`;

export const rememberedDevice = (storeId: string): string | null => window.localStorage.getItem(key("device", storeId));
export function rememberDevice(storeId: string, id: string | null): void {
  if (id) window.localStorage.setItem(key("device", storeId), id);
  else window.localStorage.removeItem(key("device", storeId));
}
export const rememberedShift = (storeId: string): boolean => window.localStorage.getItem(key("shift", storeId)) === "on";
export function rememberShift(storeId: string, on: boolean): void {
  if (on) window.localStorage.setItem(key("shift", storeId), "on");
  else window.localStorage.removeItem(key("shift", storeId));
}

/** A name an owner recognises in the list. iPads present themselves as Macs, but only iPads have touch. */
export function deviceName(userAgent: string, touchPoints: number): string {
  if (/iPhone/.test(userAgent)) return "iPhone";
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "iPad";
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? "Android phone" : "Android tablet";
  if (/Macintosh/.test(userAgent)) return "Mac";
  if (/Windows/.test(userAgent)) return "Windows";
  return /CrOS/.test(userAgent) ? "Chromebook" : "Browser";
}
export const thisDevice = (): string => deviceName(navigator.userAgent, navigator.maxTouchPoints);
