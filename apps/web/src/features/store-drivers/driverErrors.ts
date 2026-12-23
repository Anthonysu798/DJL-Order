// Which sentence a refused driver request gets.
import type { MessageKey } from "@maple/i18n";
import { ApiFailure } from "../api/index.ts";

export function driverErrorKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  const reason = e.details["reason"];
  if (reason === "DRIVER_EXISTS") return "driver.list.errors.exists";
  if (reason === "TOO_MANY_DRIVERS") return "driver.list.errors.tooMany";
  if (reason === "ON_DELIVERY") return "driver.list.errors.onDelivery";
  switch (e.code) {
    case "OTP_INVALID": return reason === "EXPIRED" ? "auth.errors.expired" : "auth.errors.wrongCode";
    case "RATE_LIMITED": return "auth.errors.rateLimited";
    case "PROVIDER_UNAVAILABLE": return "onboarding.phone.unavailable";
    case "ROLE_NOT_ALLOWED": return "shell.errors.roleNotAllowed";
    case "UNSAFE_TEXT": return "settings.errors.unsafe";
    case "VALIDATION_FAILED": return "driver.list.errors.phone";
    default: return "shell.errors.actionFailed";
  }
}
