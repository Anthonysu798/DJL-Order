// Typed POS failures (specs/00 §6, 02 §10.7). Messages never carry tokens, PII or provider error details
// (provider `detail` text can echo request values), only HTTP status and provider error codes.

export type PosErrorKind =
  | "UNSUPPORTED"
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "REJECTED"
  | "UNAVAILABLE"
  | "UNAUTHORIZED"
  | "BAD_SIGNATURE";

export interface PosAdapterErrorInit {
  /** True when a mutating request may have reached the provider (timeout, 5xx, network or unreadable reply after send). */
  readonly outcomeUnknown?: boolean;
  readonly retryAfterMs?: number | null;
  readonly httpStatus?: number | null;
  /** Provider error codes, e.g. Square `errors[].code`. Safe to log. */
  readonly providerCodes?: readonly string[];
}

export class PosAdapterError extends Error {
  readonly kind: PosErrorKind;
  /**
   * AGENTS §5: when true the provider may have applied the write. Core marks `pos_status = UNKNOWN` and calls
   * `lookupOrder(effectKey)` before any retry; never resubmit with a new key.
   */
  readonly outcomeUnknown: boolean;
  readonly retryAfterMs: number | null;
  readonly httpStatus: number | null;
  readonly providerCodes: readonly string[];

  constructor(kind: PosErrorKind, message: string, init: PosAdapterErrorInit = {}) {
    super(message);
    this.name = "PosAdapterError";
    this.kind = kind;
    this.outcomeUnknown = init.outcomeUnknown ?? false;
    this.retryAfterMs = init.retryAfterMs ?? null;
    this.httpStatus = init.httpStatus ?? null;
    this.providerCodes = init.providerCodes ?? [];
  }

  /** Worth retrying later (with the same effect key). REJECTED / UNAUTHORIZED / BAD_SIGNATURE / UNSUPPORTED are not. */
  get retryable(): boolean {
    return this.kind === "TIMEOUT" || this.kind === "RATE_LIMITED" || this.kind === "UNAVAILABLE";
  }
}

export function isPosAdapterError(value: unknown): value is PosAdapterError {
  return value instanceof PosAdapterError;
}
