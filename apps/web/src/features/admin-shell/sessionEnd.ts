// When the console session ends (09 §1), counted on this device's clock: 30 idle minutes, or 8 hours after sign-in,
// whichever comes first. Pure, with the time passed in, so the countdown is tested without waiting for it.
import type { StaffSessionEnds } from "@maple/contracts";

/** The notice shows this long before the end: time to finish a sentence, and far more than the 20 seconds WCAG 2.2.1 asks. */
export const WARN_BEFORE_MS = 5 * 60_000;
/** How often the countdown looks at the clock. */
export const TICK_MS = 5_000;
/** How often the server is asked again: now and then, and more often once the end is near or passed. */
export const ASK_EVERY_MS = 60_000;
export const ASK_EVERY_NEAR_MS = 15_000;

/** Both ends as instants of this device's clock. `idleAt` is null for a session that never goes idle. */
export interface Ends { readonly idleAt: number | null; readonly endAt: number }

export type SessionNotice =
  | { readonly kind: "none" }
  /** `idle`: nobody used the console, and staying signed in helps. `limit`: the 8 hours are nearly over, and nothing moves that. */
  | { readonly kind: "idle" | "limit"; readonly minutes: number }
  /** By this device's clock the session is over. The server has the last word (useSessionEnd.ts asks it). */
  | { readonly kind: "over" };

/** The server's instants moved onto this device's clock, so a browser whose clock is off still counts down right. */
export function endsHere(wire: StaffSessionEnds, receivedAt: number): Ends {
  const shift = receivedAt - Date.parse(wire.now);
  return { idleAt: wire.idle_ends_at === null ? null : Date.parse(wire.idle_ends_at) + shift, endAt: Date.parse(wire.ends_at) + shift };
}

const firstEnd = (ends: Ends): number => Math.min(ends.idleAt ?? Number.POSITIVE_INFINITY, ends.endAt);

export function noticeAt(ends: Ends | null, now: number): SessionNotice {
  if (!ends) return { kind: "none" };
  const left = firstEnd(ends) - now;
  if (left <= 0) return { kind: "over" };
  if (left > WARN_BEFORE_MS) return { kind: "none" };
  return { kind: ends.idleAt !== null && ends.idleAt <= ends.endAt ? "idle" : "limit", minutes: Math.ceil(left / 60_000) };
}

export const sameNotice = (a: SessionNotice, b: SessionNotice): boolean =>
  a.kind === b.kind && (a.kind === "none" || a.kind === "over" || (b.kind !== "none" && b.kind !== "over" && a.minutes === b.minutes));

/** Whether to ask the server now. Someone may have used the console in another tab, or ended this session from
 *  another device, so what is known here goes stale. */
export function shouldAsk(ends: Ends | null, now: number, askedAt: number | null): boolean {
  if (askedAt === null) return true;
  const near = ends !== null && firstEnd(ends) - now <= WARN_BEFORE_MS + ASK_EVERY_NEAR_MS;
  return now - askedAt >= (near ? ASK_EVERY_NEAR_MS : ASK_EVERY_MS);
}
