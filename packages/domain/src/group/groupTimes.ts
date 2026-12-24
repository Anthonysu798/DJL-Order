// How long a group order runs (03 CART-015): friends choose until `closes_at`, then half an hour is left for paying, and
// six hours after the start it is over whatever happened.
import type { CartStatus } from "../state/index.ts";
import { HOUR_MS, MINUTE_MS } from "../clock/index.ts";

export const GROUP_MAX_MS = 6 * HOUR_MS;
export const GROUP_PAY_MS = 30 * MINUTE_MS;
/** A friend's key opens the group's page a day longer, for "Ordered" and the ready time. */
export const GROUP_READ_MS = 24 * HOUR_MS;

/** The end of the choosing, `minutes` from now, leaving time to pay before the six hours are over. */
export function groupClosesAt(startedAt: Date, now: Date, minutes: number): Date {
  return new Date(Math.min(now.getTime() + minutes * MINUTE_MS, startedAt.getTime() + GROUP_MAX_MS - GROUP_PAY_MS));
}

export function groupCartExpiry(startedAt: Date, closesAt: Date): Date {
  return new Date(Math.min(closesAt.getTime() + GROUP_PAY_MS, startedAt.getTime() + GROUP_MAX_MS));
}

export type GroupStageValue = "OPEN" | "CLOSED" | "PAYING" | "ORDERED" | "NOT_ORDERED";

export interface GroupFacts {
  readonly closesAt: Date;
  readonly closedAt: Date | null;
  readonly cartStatus: CartStatus;
  readonly cartExpiresAt: Date;
  /** The order's own status once there is one. */
  readonly orderStatus: string | null;
}

const NOT_COOKED: ReadonlySet<string> = new Set(["REJECTED", "CANCELED", "EXPIRED"]);

export function groupStage(g: GroupFacts, now: Date): GroupStageValue {
  if (g.orderStatus !== null) return NOT_COOKED.has(g.orderStatus) ? "NOT_ORDERED" : "ORDERED";
  if (g.cartStatus === "LOCKED" || g.cartStatus === "CONVERTED") return "PAYING";
  if (g.cartStatus !== "OPEN" || g.cartExpiresAt <= now) return "NOT_ORDERED";
  return g.closedAt !== null || g.closesAt <= now ? "CLOSED" : "OPEN";
}
