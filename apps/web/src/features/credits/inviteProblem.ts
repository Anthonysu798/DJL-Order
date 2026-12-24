// What went wrong while using an invitation, in the person's words.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

const JOIN: Readonly<Record<string, MessageKey>> = {
  UNKNOWN_LINK: "growth.join.problem.UNKNOWN_LINK", YOURSELF: "growth.join.problem.YOURSELF", ALREADY_CUSTOMER: "growth.join.problem.ALREADY_CUSTOMER", PAUSED: "growth.join.problem.PAUSED",
};
const PHONE: Readonly<Record<string, MessageKey>> = {
  INVALID_NUMBER: "growth.phone.problem.invalid", INTERNET_NUMBER: "growth.phone.problem.internet", SEEN_BEFORE: "growth.phone.problem.seen", EXPIRED: "auth.errors.expired", WRONG_CODE: "auth.errors.wrongCode",
};

function keyOf(e: unknown, reasons: Readonly<Record<string, MessageKey>>): MessageKey {
  if (!(e instanceof ApiFailure)) return "growth.failed";
  if (e.code === "RATE_LIMITED") return "auth.errors.rateLimited";
  if (e.code === "ORDERING_PAUSED") return "growth.join.problem.PAUSED";
  const reason = e.details["reason"];
  return (typeof reason === "string" ? reasons[reason] : undefined) ?? "growth.failed";
}
export const joinProblem = (e: unknown): MessageKey => keyOf(e, JOIN);
export const phoneProblem = (e: unknown): MessageKey => keyOf(e, PHONE);
