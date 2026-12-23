// The client address, for rate limits only (06 §10): never logged or stored. Behind our edge it comes from the one
// header the edge overwrites (Fly-Client-IP, or CF-Connecting-IP with ingress locked to Cloudflare); X-Forwarded-For
// is never used because proxies append to it and its left-most entry is whatever the client sent (review M1).
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

export function clientIp(c: Context, edgeHeader: string | null): string {
  if (edgeHeader) {
    const value = c.req.header(edgeHeader)?.trim();
    if (value) return value.slice(0, 64);
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown"; // in-process requests (tests) have no socket
  }
}
