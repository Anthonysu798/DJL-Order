// Response envelope (specs/00 §5 step 7): `{ request_id, data }` or `{ request_id, error }`.
import { z } from "zod";
import { ERROR_CODE_LIST, ERROR_CODES, type ErrorCode } from "./codes.ts";

export const ApiErrorSchema = z.strictObject({
  code: z.enum(ERROR_CODE_LIST as [ErrorCode, ...ErrorCode[]]),
  message: z.string().max(500),
  retryable: z.boolean(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ErrorEnvelopeSchema = z.strictObject({ request_id: z.string(), error: ApiErrorSchema });

export function dataEnvelope<T extends z.ZodType>(data: T) {
  return z.strictObject({ request_id: z.string(), data });
}

/** An error a use case may throw on purpose; edges turn it into the envelope. Never carries PII in message/details. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;
  readonly retryable: boolean;
  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
    this.retryable = ERROR_CODES[code].retryable;
  }

  toJSON(): ApiError {
    return { code: this.code, message: this.message, retryable: this.retryable, ...(Object.keys(this.details).length ? { details: this.details } : {}) };
  }
}

export function httpStatusFor(code: ErrorCode): number {
  return ERROR_CODES[code].http;
}
