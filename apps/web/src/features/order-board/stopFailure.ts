// Why a food-safety stop didn't go through, in words staff can act on (08 §5, EC-243).
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

export type StopFailure = "offline" | "role" | "words" | "many" | "state" | "other";
export const stopFailureKey = (f: StopFailure): MessageKey => `safety.stop.failed.${f}`;

/** No answer, or a crash on the way: the stop may be there all the same, so the store's own state decides. */
export const mayHaveWorked = (e: unknown): boolean => !(e instanceof ApiFailure) || e.status === 0 || e.status >= 500;

export function stopFailureOf(e: unknown): StopFailure {
  if (!(e instanceof ApiFailure)) return "other";
  if (e.status === 0) return "offline";
  if (e.code === "ROLE_NOT_ALLOWED") return "role";
  if (e.code === "UNSAFE_TEXT" || e.code === "VALIDATION_FAILED") return "words";
  if (e.details["reason"] === "STOPS_OPEN") return "many";
  return e.code === "INVALID_TRANSITION" ? "state" : "other";
}
