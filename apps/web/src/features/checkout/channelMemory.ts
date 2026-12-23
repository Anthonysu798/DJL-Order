// The order page shows the order code and "Return to ChatGPT/Claude" from what the checkout already told us
// (03 §5.2 step 7). Kept in this tab's sessionStorage only; nothing personal is stored.
import type { CheckoutReview } from "@maple/contracts";

type Channel = CheckoutReview["channel"];
const CHANNELS: readonly Channel[] = ["CHATGPT", "CLAUDE", "OTHER_MCP", "WEB", "APP"];
const CODE_RE = /^[0-9A-Z]{3}-[0-9A-Z]{3}$/;
const keyFor = (orderId: string) => `maple.order.${orderId}`;

export interface PlacedOrderMemory { readonly channel: Channel | null; readonly code: string | null }

export function rememberOrder(orderId: string, review: Pick<CheckoutReview, "channel" | "order_code">): void {
  try {
    window.sessionStorage.setItem(keyFor(orderId), JSON.stringify({ channel: review.channel, code: review.order_code }));
  } catch { /* storage off: both hints are optional */ }
}

export function recallOrder(orderId: string): PlacedOrderMemory {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(keyFor(orderId)) ?? "null");
    if (typeof raw !== "object" || raw === null) return { channel: null, code: null };
    const { channel, code } = raw as { channel?: unknown; code?: unknown };
    return {
      channel: CHANNELS.find((c) => c === channel) ?? null,
      code: typeof code === "string" && CODE_RE.test(code) ? code : null,
    };
  } catch {
    return { channel: null, code: null };
  }
}
