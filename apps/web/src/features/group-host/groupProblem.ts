// What went wrong with a group order, in the words of whoever reads it. Shared by the organizer's part and the friends' page.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

const COPY: Readonly<Record<string, MessageKey>> = {
  UNSAFE_TEXT: "group.errors.name", CART_LOCKED: "group.errors.closed", ITEM_UNAVAILABLE: "group.errors.soldOut", STORE_PAUSED: "group.errors.paused", ORDERING_PAUSED: "group.errors.paused",
  MERCHANT_PAYMENTS_UNAVAILABLE: "group.errors.paused", RATE_LIMITED: "group.errors.rate", OFFLINE: "group.errors.offline",
};
const LIMIT: Readonly<Record<string, MessageKey>> = { people: "group.errors.full", person: "group.errors.limit", max_order: "group.errors.max", lines: "group.errors.max" };

export function groupProblem(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "group.errors.generic";
  if (e.details["reason"] === "NAME_TAKEN") return "group.errors.taken";
  if (e.code === "CART_LIMIT") return LIMIT[String(e.details["limit"])] ?? "group.errors.generic";
  return COPY[e.code] ?? "group.errors.generic";
}
/** The answer belongs to the name field, not to the page. */
export const isNameProblem = (key: MessageKey | null) => key === "group.errors.name" || key === "group.errors.taken";
