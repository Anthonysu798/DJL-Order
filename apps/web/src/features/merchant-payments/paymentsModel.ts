// Pure view rules for merchant payments: status chip tone and the error copy for each failure.
import type { PaymentsReadinessView } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import type { Tone } from "@maple/ui";

type CardStatus = PaymentsReadinessView["card_payments"];

export function cardStatusTone(status: CardStatus): Tone {
  if (status === "active") return "success";
  if (status === "pending") return "warning";
  if (status === "inactive") return "danger";
  return "neutral";
}

export type PaymentsProblem = { readonly key: MessageKey; readonly signIn: boolean };

export function paymentsProblem(code: string): PaymentsProblem {
  if (code === "STEP_UP_REQUIRED" || code === "UNAUTHENTICATED" || code === "SIGN_IN_REQUIRED") return { key: "payments.errors.stepUp", signIn: true };
  if (code === "ROLE_NOT_ALLOWED" || code === "NOT_FOUND") return { key: "shell.errors.roleNotAllowed", signIn: false };
  if (code === "OFFLINE") return { key: "common.states.offline", signIn: false };
  if (code === "MERCHANT_PAYMENTS_UNAVAILABLE" || code === "PROVIDER_UNAVAILABLE") return { key: "payments.errors.unavailable", signIn: false };
  return { key: "payments.errors.failed", signIn: false };
}
