// Public surface of the errors module.
export { ERROR_CODES, ERROR_CODE_LIST, type ErrorCode } from "./codes.ts";
export { AppError, ApiErrorSchema, ErrorEnvelopeSchema, dataEnvelope, httpStatusFor, type ApiError } from "./envelope.ts";
