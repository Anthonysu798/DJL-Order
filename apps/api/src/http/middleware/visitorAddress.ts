// The visitor's address as our own web server reports it. Counted only with the shared secret beside it: this api also
// answers direct calls, and anyone could write the header (10 §9).
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { MiddlewareHandler } from "hono";
import type { ApiVariables } from "./requestContext.ts";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function visitorAddress(edgeSecret: string | null): MiddlewareHandler<{ Variables: ApiVariables }> {
  const expected = edgeSecret ? digest(edgeSecret) : null;
  return async (c, next) => {
    const proof = c.req.header("x-djl-edge"), visitor = c.req.header("x-djl-visitor");
    if (expected && proof && visitor && isIP(visitor) && timingSafeEqual(digest(proof), expected)) c.set("visitorIp", visitor);
    await next();
  };
}
