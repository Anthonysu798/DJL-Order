// Fixed-window limits from specs/06 §10. The deployed server counts in Postgres (`rate_limit_hit`, migration 0019) so
// every instance shares one budget; this in-process class serves tests and is the same contract (DECISIONS-LOG 2026-12-21). Keys never hold PII: hashed IPs, cart ids, user ids.
import { createHash } from "node:crypto";

export interface Limit {
  readonly name: string;
  readonly max: number;
  readonly windowMs: number;
}

export const LIMITS = {
  searchPerMinute: { name: "search.min", max: 30, windowMs: 60_000 },
  searchPerDay: { name: "search.day", max: 300, windowMs: 86_400_000 },
  cartWrites: { name: "cart.write", max: 60, windowMs: 60_000 },
  quotes: { name: "quote", max: 20, windowMs: 60_000 },
  checkoutLinks: { name: "checkout", max: 5, windowMs: 600_000 },
  savedPay: { name: "saved.pay", max: 40, windowMs: 60_000 }, // one tap, then the card asks how it went every 2 s
  guestCarts: { name: "guest.cart", max: 10, windowMs: 3_600_000 },
  orderWrites: { name: "order.write", max: 10, windowMs: 600_000 },
  cartLookupFailures: { name: "cart.miss", max: 30, windowMs: 600_000 },
} as const satisfies Record<string, Limit>;

export const MAX_KEYS = 50_000;

/** What tools need: one counted hit → null (allowed) or seconds to wait. Shared (Postgres) in deployed MCP, in-process in tests. */
export interface Limiter {
  hit(limit: Limit, subject: string): Promise<number | null> | number | null;
}

export class RateLimiter implements Limiter {
  readonly #now: () => number;
  readonly #windows = new Map<string, { start: number; count: number }>();

  constructor(now: () => number) {
    this.#now = now;
  }

  /** Counts one hit; returns null when allowed, else the seconds until the window resets. */
  hit(limit: Limit, subject: string): number | null {
    const now = this.#now();
    const key = `${limit.name}:${subject}`;
    const w = this.#windows.get(key);
    if (!w || now - w.start >= limit.windowMs) {
      if (this.#windows.size >= MAX_KEYS) this.#sweep(now);
      this.#windows.set(key, { start: now, count: 1 });
      return null;
    }
    if (w.count >= limit.max) return Math.max(1, Math.ceil((w.start + limit.windowMs - now) / 1000));
    w.count += 1;
    return null;
  }

  /** Drops expired windows, then the oldest tenth (Map order = creation order). Never clears everything: a flood of
   * new keys must not reset the limits of real callers (review M2). */
  #sweep(now: number): void {
    for (const [key, w] of this.#windows) if (now - w.start >= 86_400_000) this.#windows.delete(key);
    let excess = this.#windows.size - Math.floor(MAX_KEYS * 0.9);
    for (const key of this.#windows.keys()) {
      if (excess-- <= 0) break;
      this.#windows.delete(key);
    }
  }
}

const hashed = (s: string) => createHash("sha256").update(`maple-rl|${s}`).digest("base64url").slice(0, 22);

/** The /64 network of an IPv6 address (one subscriber usually holds a whole /64, so per-address limits are free to
 *  dodge — review M1). IPv4 and anything unparsable stay as given. */
export function ipNetwork(ip: string): string {
  const addr = ip.replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (!addr.includes(":") || /\d+\.\d+\.\d+\.\d+$/.test(addr)) return ip;
  const [head = "", tail = ""] = addr.split("::");
  const left = head ? head.split(":") : [];
  const right = addr.includes("::") && tail ? tail.split(":") : [];
  const groups = addr.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return ip;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/** Rate-limit subject for an IP (IPv6 by /64) without keeping the address itself. */
export function ipSubject(ip: string): string {
  return hashed(ipNetwork(ip));
}

/** Hashed host user id, or null when absent or malformed (bounded, printable: it is caller-supplied). */
export function hostSubjectOf(raw: unknown): string | null {
  return typeof raw === "string" && /^[\x21-\x7e]{8,256}$/.test(raw) ? hashed(`oai|${raw}`) : null;
}
