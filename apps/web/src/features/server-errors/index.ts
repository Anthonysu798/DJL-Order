// Errors of the website's own server (13 §6.1): one redacted line in the log and, with SENTRY_DSN, a report. The path is the route's
// pattern (/o/[id]), never the address somebody opened: that can hold an order's id or a search.
import { createLogger, reportingSink, stdoutSink } from "@maple/observability";
import type { Instrumentation } from "next";

const release = (process.env.VERCEL_GIT_COMMIT_SHA ?? "0000000").slice(0, 7);
const logger = createLogger({
  service: "web", bindings: { version: release },
  sink: reportingSink(stdoutSink, { dsn: process.env.SENTRY_DSN, environment: process.env.MAPLE_ENV ?? process.env.VERCEL_ENV ?? "local", release }),
});

export function reportPageError(...[error, request, context]: Parameters<Instrumentation.onRequestError>): void {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
  logger.error("web.page_failed", { route: context.routePath, kind: context.routeType, method: request.method, digest, err: error });
}
