// What went wrong while using an invitation, in the person's words.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

/** Whatever the reason: a link or a number must not tell who is a customer here. */
const JOIN: Readonly<Record<string, MessageKey>> = { CANNOT_USE: "growth.join.cannotUse" };
const PHONE: Readonly<Record<string, MessageKey>> = {
  INVALID_NUMBER: "growth.phone.problem.invalid", INTERNET_NUMBER: "growth.phone.problem.internet", NOT_CHECKED: "growth.phone.problem.notChecked", CANNOT_USE: "growth.join.cannotUse", EXPIRED: "auth.errors.expired", WRONG_CODE: "auth.errors.wrongCode",
};

function keyOf(e: unknown, reasons: Readonly<Record<string, MessageKey>>): MessageKey {
  if (!(e instanceof ApiFailure)) return "growth.failed";
  if (e.code === "RATE_LIMITED") return "auth.errors.rateLimited";
  if (e.code === "ORDERING_PAUSED") return "growth.join.paused";
  const reason = e.details["reason"];
  return (typeof reason === "string" ? reasons[reason] : undefined) ?? "growth.failed";
}
/** The answer to the first try got lost: the number is confirmed, so the page only has to read on. */
export const alreadyConfirmed = (e: unknown): boolean => e instanceof ApiFailure && e.details["reason"] === "ALREADY_CONFIRMED";
export const joinProblem = (e: unknown): MessageKey => keyOf(e, JOIN);
export const phoneProblem = (e: unknown): MessageKey => keyOf(e, PHONE);
