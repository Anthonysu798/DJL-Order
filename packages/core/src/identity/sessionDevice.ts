// What a session remembers about where it was opened (09 §1, SEC-013), so its owner can recognise it in "where you're
// signed in". The User-Agent header is whatever the client sent: it is data, never markup, and it is cleaned here so no
// caller can store it raw. Both values are personal data: never logged, and forgotten when the session ends (0066).
import { isIP } from "node:net";

export interface SessionDevice {
  /** The request's User-Agent header as received; cleaned before it is stored. */
  readonly userAgent: string | null;
  /** From the same trusted source as the audit log's actor_ip (never a raw X-Forwarded-For). */
  readonly ip: string | null;
}

export const USER_AGENT_MAX = 300;
/** Control characters (line breaks, escapes) and invisible format characters: bidi overrides, zero-width, tag characters. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;

/** Counted in code points, like the column's char_length check, and never cut inside one. */
export function cleanUserAgent(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = Array.from(raw.replace(UNPRINTABLE, "").trim()).slice(0, USER_AGENT_MAX).join("").trim();
  return text === "" ? null : text;
}

/** An inet column takes no zone ("fe80::1%en0") and nothing that is not an address; a bad value must never fail a sign-in. */
export function cleanIp(raw: string | null | undefined): string | null {
  const ip = raw?.split("%")[0]?.trim() ?? "";
  return isIP(ip) ? ip : null;
}
