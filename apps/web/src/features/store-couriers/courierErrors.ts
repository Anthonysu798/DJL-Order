// Which sentence a refused courier request gets.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

export interface CourierProblem { readonly key: MessageKey; /** Offer "Sign in again". */ readonly signIn: boolean }

export function courierProblem(e: unknown): CourierProblem {
  const say = (key: MessageKey, signIn = false): CourierProblem => ({ key, signIn });
  if (!(e instanceof ApiFailure)) return say("shell.errors.actionFailed");
  const reason = e.details["reason"];
  switch (e.code) {
    case "STEP_UP_REQUIRED": case "SIGN_IN_REQUIRED": case "UNAUTHENTICATED": return say("couriers.errors.signIn", true);
    case "PROVIDER_UNAVAILABLE": return say("couriers.errors.noAnswer");
    case "RATE_LIMITED": return say("couriers.errors.tooMany");
    case "FULFILLMENT_UNAVAILABLE": return say("couriers.errors.notHere");
    case "ROLE_NOT_ALLOWED": return say("shell.errors.roleNotAllowed");
    case "OFFLINE": return say("common.states.offline");
    case "VALIDATION_FAILED": return say("couriers.errors.keys"); // refused by the company, or not even shaped like a key
    case "INVALID_TRANSITION": return say(reason === "OTHER_ACCOUNT" ? "couriers.errors.other" : "shell.errors.actionFailed");
    default: return say("shell.errors.actionFailed");
  }
}
