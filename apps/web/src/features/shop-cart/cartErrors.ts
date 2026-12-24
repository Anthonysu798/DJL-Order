// Error codes of cart, quote and checkout creation → what the customer reads. Nothing has been charged at this point.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

const COPY: Readonly<Record<string, MessageKey>> = {
  STORE_PAUSED: "shop.errors.paused", STORE_CLOSED: "shop.errors.closed", ORDERING_PAUSED: "shop.errors.ordering", ORDERING_DISABLED: "shop.errors.ordering",
  MERCHANT_PAYMENTS_UNAVAILABLE: "shop.errors.payments", ITEM_UNAVAILABLE: "shop.errors.unavailable", REQUIRED_OPTIONS_MISSING: "shop.errors.options",
  FULFILLMENT_UNAVAILABLE: "shop.errors.fulfillment", RATE_LIMITED: "shop.errors.rate", OFFLINE: "shop.errors.offline", CART_LOCKED: "shop.errors.locked", CART_LIMIT: "shop.errors.limit", REVISION_CONFLICT: "shop.errors.moved",
};

export interface CartProblem { readonly code: string; readonly key: MessageKey; readonly minCents: number | null }
/** Asking again gives the same answer, so there is no "Try again" beside it. */
export const isFinal = (p: CartProblem | null) => p?.code === "ORDERING_PAUSED";

export function cartProblem(e: unknown): CartProblem {
  const code = e instanceof ApiFailure ? e.code : "INTERNAL";
  const min = e instanceof ApiFailure ? e.details["min_order_cents"] : undefined;
  if (code === "BELOW_MINIMUM" && typeof min === "number") return { code, key: "shop.errors.minimum", minCents: min };
  return { code, key: COPY[code] ?? "shop.errors.generic", minCents: null };
}

/** The cart can no longer be filled by this browser: finished, expired, or someone else's. */
export const isGone = (e: unknown) => e instanceof ApiFailure && (e.status === 404 || e.status === 401);
