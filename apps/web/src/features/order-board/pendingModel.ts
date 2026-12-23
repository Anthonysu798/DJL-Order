// Actions tapped while offline (MRC-012, 08 §4.7): one per order, kept with the Idempotency-Key of the first try, so a
// request that did reach DJL Order before the line dropped is answered again instead of done twice.
import type { ActionOutcome } from "./actionOutcome.ts";
import type { BoardAction } from "./boardApi.ts";

/** Ids, the short code and the staff's own choice; never the customer's name, note or address (08 §7a). */
export interface PendingAction {
  readonly orderId: string;
  /** Who tapped (an id). A colleague who signs in next never sends it under their own name. */
  readonly by: string;
  readonly storeId: string;
  readonly code: string;
  readonly version: number;
  /** The order as the staff member saw it (decidedOn), so a late tap never lands on top of a colleague's decision. */
  readonly seen: string;
  readonly action: BoardAction;
  readonly key: string;
  readonly at: number;
}

const QUEUEABLE = ["accept", "accept-with-changes", "reject", "preparing", "ready", "adjust-prep"] as const;
export type QueueableKind = (typeof QUEUEABLE)[number];

/** Handing over without a code, cancelling and giving an order to a driver need an answer now, so they never wait. */
export const queueableKind = (kind: BoardAction["kind"]): QueueableKind | null => QUEUEABLE.find((k) => k === kind) ?? null;

export const KEEP_MS = 24 * 60 * 60 * 1000;
export const stillKept = (p: PendingAction, nowMs: number, userId: string): boolean => p.by === userId && nowMs - p.at < KEEP_MS;

/** What a late answer means: try again on the next connection, or the order moved on before the tap arrived. */
export type Late = "again" | "expired" | "moved";
export function lateOutcome(o: ActionOutcome): Late {
  if (o.kind === "offline" || o.kind === "failed") return "again";
  return o.kind === "changed" && o.order.status === "EXPIRED" ? "expired" : "moved";
}
