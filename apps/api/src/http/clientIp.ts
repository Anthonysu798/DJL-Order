// The caller's address for the admin audit log (09 §1). Behind our edge it is the one header the edge overwrites;
// X-Forwarded-For is never used, because its left-most entry is whatever the client sent. Never written to logs.
import { isIP } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

export function clientIp(c: Context, trustedHeader: string | null): string | null {
  const vouched: unknown = c.get("visitorIp"); // our web server passed it on, with proof (middleware/visitorAddress.ts)
  if (typeof vouched === "string") return vouched;
  let value: string | undefined;
  if (trustedHeader) value = c.req.header(trustedHeader)?.trim();
  else {
    try { value = getConnInfo(c).remote.address; } catch { value = undefined; } // in-process requests (tests) have no socket
  }
  const bare = value?.split("%")[0] ?? ""; // a link-local zone ("fe80::1%en0") passes isIP, and Postgres inet refuses it
  return isIP(bare) ? bare : null;
}

/** Who a per-visitor limit counts: the address, or for IPv6 its first 64 bits, since one home or server gets all of those.
 * Null without the edge's header, because then every visitor would share the web server's address. */
export function visitorOf(c: Context, trustedHeader: string | null): string | null {
  const ip = trustedHeader ? clientIp(c, trustedHeader) : null;
  if (!ip || isIP(ip) === 4) return ip;
  const canonical = new URL(`http://[${ip.split("%")[0] ?? ""}]`).hostname.slice(1, -1); // lower case, no leading zeros, no dotted tail
  const [front = "", back] = canonical.split("::");
  const [a, b] = [front, back ?? ""].map((part) => (part === "" ? [] : part.split(":"))) as [string[], string[]];
  const groups = back === undefined ? a : [...a, ...Array<string>(8 - a.length - b.length).fill("0"), ...b];
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") return canonical; // an IPv4 address in IPv6 form
  return `${groups.slice(0, 4).join(":")}::/64`;
}
