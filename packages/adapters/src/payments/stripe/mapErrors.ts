// Stripe SDK error → PaymentsProviderError (port kinds in ../types.ts). The new error carries the operation label,
// HTTP status and Stripe's error *code* only: never Stripe's message (it can echo request values such as emails),
// never a request body, never a key. AGENTS §5: an unknown outcome (connection error, timeout, 5xx) is UNKNOWN_OUTCOME
// so the caller reconciles by reading the object back instead of retrying with a new idempotency key.
// Error classes: https://docs.stripe.com/error-handling · https://docs.stripe.com/error-codes
// SDK: stripe/esm/Error.d.ts (StripeError.type is the class name, e.g. "StripeCardError").
import Stripe from "stripe";
import { PaymentsProviderError, type PaymentsErrorKind } from "../types.ts";

/** Codes that mean "the object exists but its state refuses this call". */
const INVALID_STATE_CODES: ReadonlySet<string> = new Set([
  "payment_intent_unexpected_state",
  "charge_already_captured",
  "charge_already_refunded",
  "charge_expired_for_capture",
  "charge_disputed",
  "checkout_session_already_expired",
  "checkout_session_not_expirable",
]);

function isInvalidStateCode(code: string): boolean {
  return INVALID_STATE_CODES.has(code) || code.endsWith("_unexpected_state") || (code.startsWith("checkout_session_") && code !== "checkout_session_not_found");
}

function invalidRequestKind(code: string | null, statusCode: number | undefined): PaymentsErrorKind {
  if (code === "resource_missing" || code === "not_found" || statusCode === 404) return "NOT_FOUND";
  if (code !== null && isInvalidStateCode(code)) return "INVALID_STATE";
  return "INVALID_REQUEST";
}

function kindByStatus(statusCode: number | undefined, code: string | null): PaymentsErrorKind {
  if (statusCode === undefined || statusCode >= 500) return "UNKNOWN_OUTCOME";
  if (statusCode === 429) return "RATE_LIMITED";
  if (statusCode === 401 || statusCode === 403) return "AUTH";
  if (statusCode === 402) return "DECLINED";
  return invalidRequestKind(code, statusCode);
}

function kindOf(err: InstanceType<typeof Stripe.errors.StripeError>, code: string | null): PaymentsErrorKind {
  const E = Stripe.errors;
  if (err instanceof E.StripeConnectionError) return "UNKNOWN_OUTCOME";
  if (err instanceof E.StripeAPIError) return (err.statusCode ?? 500) >= 500 ? "UNKNOWN_OUTCOME" : kindByStatus(err.statusCode, code);
  if (err instanceof E.StripeCardError) return "DECLINED";
  if (err instanceof E.StripeAuthenticationError || err instanceof E.StripePermissionError) return "AUTH";
  if (err instanceof E.StripeRateLimitError) return "RATE_LIMITED";
  // Same key still in flight (409) or replayed with other params (400): the first request may have taken effect. Never
  // treat it as "nothing happened" (security review M1); resolve by query or a same-key retry.
  if (err instanceof E.StripeIdempotencyError) return "UNKNOWN_OUTCOME";
  if (err instanceof E.StripeInvalidRequestError) return invalidRequestKind(code, err.statusCode);
  if (err instanceof E.StripeSignatureVerificationError) return "SIGNATURE";
  // v2 error classes (AlreadyCanceledError, …) and anything new: decide by HTTP status.
  return kindByStatus(err.statusCode, code);
}

function providerCode(err: InstanceType<typeof Stripe.errors.StripeError>): string | null {
  const code = err.decline_code !== undefined && err.decline_code !== "" ? err.decline_code : err.code;
  return typeof code === "string" && /^[a-z0-9_.]{1,100}$/.test(code) ? code : null;
}

/** Maps anything thrown by a Stripe call. A non-Stripe error after a send may have reached Stripe: UNKNOWN_OUTCOME. */
export function mapStripeError(err: unknown, operation: string): PaymentsProviderError {
  if (err instanceof PaymentsProviderError) return err;
  if (!(err instanceof Stripe.errors.StripeError)) {
    return new PaymentsProviderError("UNKNOWN_OUTCOME", `Stripe ${operation}: unexpected client error`);
  }
  // Named apart from a real timeout, so repeats of our own request never count as an outage (EC-074).
  const code = err instanceof Stripe.errors.StripeIdempotencyError ? "idempotency_error" : providerCode(err);
  const rawCode = typeof err.code === "string" ? err.code : null;
  const kind = kindOf(err, rawCode);
  const status = err.statusCode === undefined ? "no response" : `HTTP ${err.statusCode}`;
  return new PaymentsProviderError(kind, `Stripe ${operation} failed (${kind}, ${status}${code ? `, ${code}` : ""})`, code);
}

/** Runs a Stripe call and rethrows any failure as a PaymentsProviderError. */
export async function callStripe<T>(operation: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    throw mapStripeError(err, operation);
  }
}
