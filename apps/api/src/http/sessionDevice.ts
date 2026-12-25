// Where a sign-in came from, for the session it opens (SEC-013, 09 §1): the browser's own name and the caller's address.
// The address is the one the audit log uses (clientIp.ts), never a raw X-Forwarded-For. The header is passed on as it
// came; core cleans and cuts it before it is stored. Neither is ever written to logs.
import type { SessionDevice } from "@maple/core";
import type { Context } from "hono";
import { clientIp } from "./clientIp.ts";

/** A request that only refreshes what is on screen (a poll) says so with this header; it never counts as activity. */
export const BACKGROUND_HEADER = "X-Maple-Background";

export function sessionDevice(c: Context, trustedIpHeader: string | null): SessionDevice {
  return { userAgent: c.req.header("user-agent") ?? null, ip: clientIp(c, trustedIpHeader) };
}
