// Pure rules for the checkout page: link key from the fragment, expiry countdown, confirmation polling phases,
// display labels and idempotency keys per user action. No prices are computed here (AGENTS §5 Money).
import type { CheckoutReview } from "@maple/contracts";
import { formatPercent, type Locale } from "@maple/i18n";
import { reviewProblem } from "./checkoutErrors.ts";

/** 32 random bytes, base64url without padding (contracts CheckoutLinkKey). */
const LINK_KEY = /^[A-Za-z0-9_-]{43}$/;

/** `#k=<key>` → key, or null when absent or malformed (03 §5.1). */
export function readFragmentKey(hash: string): string | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return null;
  const key = new URLSearchParams(raw).get("k");
  return key && LINK_KEY.test(key) ? key : null;
}

/** CHK-004: the countdown shows in the last 5 minutes; at 0 Pay becomes "Refresh price". */
export const HOLD_WARNING_MS = 5 * 60_000;
/** Screen readers hear the countdown once at 2 minutes and once at 0 (07 CountdownPill). */
export const HOLD_ANNOUNCE_MS = 2 * 60_000;

export type HoldState = "hidden" | "visible" | "ended";

export function holdRemainingMs(expiresAtIso: string, nowMs: number): number {
  return Math.max(0, Date.parse(expiresAtIso) - nowMs);
}

export function holdState(remainingMs: number): HoldState {
  if (remainingMs <= 0) return "ended";
  return remainingMs <= HOLD_WARNING_MS ? "visible" : "hidden";
}

/** 03 §5.2 step 6: 1 s polls; after 15 s say payment was received; after 2 min stop and show support. */
export const POLL_EVERY_MS = 1000;
export const POLL_SLOW_AFTER_MS = 15_000;
export const POLL_GIVE_UP_AFTER_MS = 120_000;

export type PollPhase = "sending" | "slow" | "support";

export function pollPhase(elapsedMs: number): PollPhase {
  if (elapsedMs >= POLL_GIVE_UP_AFTER_MS) return "support";
  return elapsedMs >= POLL_SLOW_AFTER_MS ? "slow" : "sending";
}

/** A confirmation can still be landing right after the form broke off, so "unpaid" is believed only after this long. */
export const UNPAID_AFTER_MS = 8_000;

/** We don't know whether the payment went through: what the provider's answer (via our server) says so far. */
export function uncertainOutcome(received: boolean | undefined, elapsedMs: number): "paid" | "unpaid" | "waiting" {
  if (received === true) return "paid";
  return received === false && elapsedMs >= UNPAID_AFTER_MS ? "unpaid" : "waiting";
}

/** 130000 ppm → "13%", 99750 ppm → "9.975%" (fr-CA "13 %"). Display only; tax amounts come from the server. */
export function formatTaxRate(ratePpm: number, locale: Locale): string {
  return formatPercent(ratePpm / 1_000_000, locale, 3);
}

/** A short, speakable reference from an order UUID: last six hex digits, "3F9-A1C". */
export function shortOrderRef(orderId: string): string {
  const hex = orderId.replace(/-/g, "").slice(-6).toUpperCase();
  return `${hex.slice(0, 3)}-${hex.slice(3)}`;
}

/**
 * One Idempotency-Key per user action: retrying the same action (same name + payload) reuses its key so the server
 * replays instead of repeating; a different action gets a new key (AGENTS §5, UX-006-3).
 */
export function createActionKeys(generate: () => string = () => crypto.randomUUID()) {
  const keys = new Map<string, string>();
  return {
    keyFor(action: string): string {
      const existing = keys.get(action);
      if (existing) return existing;
      const key = generate();
      keys.set(action, key);
      return key;
    },
    settle(action: string): void {
      keys.delete(action);
    },
  };
}
export type ActionKeys = ReturnType<typeof createActionKeys>;

/** One answer while waiting for the order. A closed checkout can't turn into an order any more, however sure the bank's
 *  yes was (EC-243: the restaurant was stopped, and the hold is let go). */
export function pollOutcome(review: Pick<CheckoutReview, "status" | "payment_received">, uncertain: boolean, elapsedMs: number): "paid" | "unpaid" | "waiting" {
  if (reviewProblem(review.status) !== null) return "unpaid";
  return uncertain ? uncertainOutcome(review.payment_received, elapsedMs) : "waiting";
}
