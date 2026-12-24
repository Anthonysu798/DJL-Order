// Every failure leaves as the canonical envelope (specs/00 §5 step 7). Unexpected errors are logged (redacted)
// and returned as INTERNAL with no internals in the body.
import { AppError, httpStatusFor, type ApiError, type ErrorCode } from "@maple/contracts";
import { databaseUnavailable } from "@maple/core";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiVariables } from "./requestContext.ts";

type Ctx = Context<{ Variables: ApiVariables }>;

export function errorBody(c: Ctx, error: ApiError) {
  return { request_id: c.get("requestId") ?? "req_unknown", error };
}

export function sendError(c: Ctx, code: ErrorCode, message: string, details?: Record<string, unknown>): Response {
  const err = new AppError(code, message, details);
  return c.json(errorBody(c, err.toJSON()), httpStatusFor(code) as ContentfulStatusCode);
}

/** Why a restaurant may not sell is its own business (S1, S2, S5): a stop, a licence, a closed place. */
const PRIVATE_REASONS: ReadonlySet<unknown> = new Set(["SAFETY_STOP", "PERMIT", "AREA_CLOSED"]);
/** The people who run the restaurant, drive for it or work here do read it. Every other route is a customer's. */
const STAFF_ROUTES = /^\/v1\/(merchant|admin|driver)(\/|$)/;

/** What the caller reads. A private reason stays in our log, and the body is the same as for an ordinary pause. */
function shownError(error: AppError, c: Ctx): ApiError {
  const { details, ...shown } = error.toJSON();
  if (!details) return shown;
  if (STAFF_ROUTES.test(c.req.path) || !PRIVATE_REASONS.has(details["reason"])) return { ...shown, details };
  c.get("log")?.info("http.refused", { code: error.code, reason: details["reason"], route: c.req.routePath });
  const rest = Object.fromEntries(Object.entries(details).filter(([key]) => key !== "reason"));
  return Object.keys(rest).length > 0 ? { ...shown, details: rest } : shown;
}

export function onError(error: Error, c: Ctx): Response {
  if (error instanceof AppError) return c.json(errorBody(c, shownError(error, c)), httpStatusFor(error.code) as ContentfulStatusCode);
  if (error instanceof HTTPException && error.status === 413) return sendError(c, "PAYLOAD_TOO_LARGE", "Request body is too large");
  if (error instanceof HTTPException && error.status < 500) return sendError(c, "VALIDATION_FAILED", "The request could not be read");
  if (databaseUnavailable(error)) { // EC-223
    c.get("log")?.error("http.db_unavailable", { err: error, route: c.req.routePath });
    c.header("Retry-After", "3");
    return sendError(c, "RETRYABLE", "We're briefly unavailable. Try again in a few seconds.");
  }
  c.get("log")?.error("http.unhandled", { err: error, route: c.req.routePath });
  return sendError(c, "INTERNAL", "Something went wrong on our side. Try again.");
}

export function notFound(c: Ctx): Response {
  return sendError(c, "NOT_FOUND", "Not found");
}
