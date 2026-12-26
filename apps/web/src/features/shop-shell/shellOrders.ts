// The order that is on its way, for the ticket at the top of the rail. Stages are the server's; nothing is guessed.
import type { AccountOrders } from "@maple/contracts";

export type ShellOrder = AccountOrders["orders"][number];
export type LiveStage = "AWAITING_PAYMENT" | "WAITING_FOR_RESTAURANT" | "PREPARING" | "READY_FOR_PICKUP" | "COURIER_ON_THE_WAY_TO_RESTAURANT" | "OUT_FOR_DELIVERY";

/** How far along each stage is, out of the ticket's five segments (the last one fills when the order is done). */
const STEP: Readonly<Record<LiveStage, number>> = {
  AWAITING_PAYMENT: 0, WAITING_FOR_RESTAURANT: 1, PREPARING: 2, COURIER_ON_THE_WAY_TO_RESTAURANT: 2, READY_FOR_PICKUP: 3, OUT_FOR_DELIVERY: 3,
};
export const TICKET_SEGMENTS = 5;

export const isLive = (stage: string): stage is LiveStage => Object.hasOwn(STEP, stage);
export const liveOrders = (orders: readonly ShellOrder[]): readonly ShellOrder[] => orders.filter((o) => isLive(o.stage));

/** "d" done, "n" now, "" still to come: the classes of the five segments. */
export function ticketSegments(stage: LiveStage): readonly ("d" | "n" | "")[] {
  const at = STEP[stage];
  return Array.from<unknown, "d" | "n" | "">({ length: TICKET_SEGMENTS }, (_, i) => (i < at ? "d" : i === at ? "n" : ""));
}
