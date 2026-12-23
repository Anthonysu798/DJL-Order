// Domain refusals → public error codes (packages/contracts/errors). Anything unexpected stays an internal error.
import { AppError } from "@maple/contracts";
import { DomainError } from "@maple/domain";

const SAME_CODE = new Set(["ITEM_UNAVAILABLE", "INVALID_OPTION", "REQUIRED_OPTIONS_MISSING", "CART_LIMIT", "INVALID_TRANSITION", "CHANGES_TOO_LARGE"]);

export function toAppError(error: unknown): unknown {
  if (!(error instanceof DomainError)) return error;
  if (SAME_CODE.has(error.code)) {
    return new AppError(error.code as "ITEM_UNAVAILABLE", error.message, { ...error.details });
  }
  if (error.code === "CART_NOT_EDITABLE") return new AppError("CART_LOCKED", "This cart can no longer be changed", { ...error.details });
  if (error.code === "LINE_ITEMS_MISMATCH") return error; // a bug, never a user error
  return new AppError("VALIDATION_FAILED", error.message, { reason: error.code, ...error.details });
}

/** Runs `fn` and rethrows domain refusals as AppErrors. */
export async function mappingDomainErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw toAppError(error);
  }
}
