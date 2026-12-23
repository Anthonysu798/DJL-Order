// Public surface of the saved-payment module (specs/06 §5.9b, 04 §9).
export {
  ATTEMPT_MACHINE, SAVED_PAY_CHECK_MS, SAVED_PAY_MAX_CENTS, SAVED_PAY_MAX_DECLINES, SAVED_PAY_MAX_PER_DAY, attemptOutcome, savedPayRefusal,
  type AttemptStatus, type SavedPayFacts, type SavedPayRefusal,
} from "./savedPayment.ts";
