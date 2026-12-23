// Request id + per-request logger. The id is ours (never trusted from the client) and is echoed in every envelope.
import { randomUUID } from "node:crypto";
import type { Logger } from "@maple/observability";
import type { MiddlewareHandler } from "hono";
import type { SessionVariables } from "./session.ts";

/** Session fields are set by sessionContext/requireMerchant on routes that use them. */
export interface ApiVariables extends SessionVariables {
  requestId: string;
  /** Set by visitorAddress when our own web server vouches for it. */
  visitorIp?: string;
  log: Logger;
}

export function requestContext(logger: Logger): MiddlewareHandler<{ Variables: ApiVariables }> {
  return async (c, next) => {
    const requestId = `req_${randomUUID().replace(/-/g, "")}`;
    const log = logger.child({ request_id: requestId });
    c.set("requestId", requestId);
    c.set("log", log);
    c.header("X-Request-Id", requestId);
    const started = performance.now();
    await next();
    // Path only (no query string: it could carry search text). Never headers or bodies.
    log.info("http.request", { method: c.req.method, route: c.req.routePath, status: c.res.status, ms: Math.round(performance.now() - started) });
  };
}
