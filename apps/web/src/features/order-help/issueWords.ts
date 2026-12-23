// The customer's words for a support category, and for a send that didn't work.
import type { OrderIssueBody, SupportCategory } from "@maple/contracts";
import { ApiFailure } from "../api/index.ts";

/** Staff use more categories than the report form offers; the customer reads the form's. */
export function categoryWord(c: SupportCategory): OrderIssueBody["category"] {
  if (c === "ALLERGY") return "ALLERGY_REACTION";
  return c === "PAYMENT" || c === "ACCOUNT" || c === "SAFETY" ? "OTHER" : c;
}

export function problemOf(e: unknown): "failed" | "offline" | "limited" {
  if (!(e instanceof ApiFailure)) return "failed";
  return e.code === "OFFLINE" ? "offline" : e.code === "RATE_LIMITED" ? "limited" : "failed";
}
