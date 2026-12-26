// The customer's words for a support category, and for a send that didn't work.
import type { OrderIssueBody, SupportCategory } from "@maple/contracts";
import { Alert02Icon, BubbleChatIcon, Clock01Icon, DeliveryTruck01Icon, RepeatIcon, ShoppingBag01Icon, SpoonAndForkIcon, type IconGlyph } from "@maple/ui";
import { ApiFailure } from "../api/index.ts";

export type IssueCategory = OrderIssueBody["category"];
/** The seven kinds a report can be, in the order they are offered. */
export const CATEGORIES = ["MISSING_ITEM", "WRONG_ITEM", "QUALITY", "LATE", "NOT_DELIVERED", "ALLERGY_REACTION", "OTHER"] as const satisfies readonly IssueCategory[];
export const CATEGORY_ICON: Readonly<Record<IssueCategory, IconGlyph>> = {
  MISSING_ITEM: ShoppingBag01Icon, WRONG_ITEM: RepeatIcon, QUALITY: SpoonAndForkIcon, LATE: Clock01Icon, NOT_DELIVERED: DeliveryTruck01Icon,
  ALLERGY_REACTION: Alert02Icon, OTHER: BubbleChatIcon,
};
/** A report's description and an answer share this limit (contracts: OrderIssueBody, OrderSupportReply). */
export const MAX_WORDS = 1_000;

/** Staff use more categories than the report form offers; the customer reads the form's. */
export function categoryWord(c: SupportCategory): IssueCategory {
  if (c === "ALLERGY") return "ALLERGY_REACTION";
  return c === "PAYMENT" || c === "ACCOUNT" || c === "SAFETY" ? "OTHER" : c;
}

export type SendProblem = "failed" | "offline" | "limited";
export function problemOf(e: unknown): SendProblem {
  if (!(e instanceof ApiFailure)) return "failed";
  return e.code === "OFFLINE" ? "offline" : e.code === "RATE_LIMITED" ? "limited" : "failed";
}
