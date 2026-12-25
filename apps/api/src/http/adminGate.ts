// The door in front of every /v1/admin/* route (specs/09 §1, §12), whatever the handler behind it remembers to check:
//   1. writes only from the console's own origin, 2. ADMIN_IP_ALLOWLIST, 3. a session whose user is staff, 4. request limits,
//   5. one answer per Idempotency-Key for a write (adminWriteOnce.ts).
// Whoever fails 1–3 gets the 404 of a path that doesn't exist. The limits come last, so a stranger can't learn that the
// console is here by being slowed down. Handlers still ask who is calling (adminActor.ts): this is the second lock.
import { createHash } from "node:crypto";
import { AppError } from "@maple/contracts";
import { hitSharedLimit, loadAdminRole, loadStaffRole, sessionMayUseAdmin, type AdminDeps, type SharedLimit } from "@maple/core";
import type { MiddlewareHandler } from "hono";
import type { ApiConfig } from "../config.ts";
import { ipAllowed } from "../ipRanges.ts";
import { adminActorOf, type AdminCtx } from "./adminActor.ts";
import { adminWriteOnce } from "./adminWriteOnce.ts";
import { clientIp, visitorOf } from "./clientIp.ts";
import type { ApiVariables } from "./middleware/index.ts";
import type { ApiServices } from "./services.ts";

/** Everything a signed-in staff member asks for. A console polls a few pages; a script would need thousands. */
export const ADMIN_REQUESTS: SharedLimit = { name: "admin.session", max: 600, windowMs: 60_000 };
/** Answers to the second step: a code or a passkey. The TOTP lock (five misses) stays the main guard; this slows a script. */
export const SECOND_STEP_TRIES: SharedLimit = { name: "admin.mfa", max: 10, windowMs: 60_000 };
export const SECOND_STEP_TRIES_PER_ADDRESS: SharedLimit = { name: "admin.mfa.ip", max: 10, windowMs: 60_000 };

const SECOND_STEP: ReadonlySet<string> = new Set(["/v1/admin/mfa/verify", "/v1/admin/mfa/passkeys/check"]);
/** Reachable with a role but before the second step: how a person finds out what to set up, and sets it up. */
const beforeSecondStep = (path: string) => path === "/v1/admin/me" || path.startsWith("/v1/admin/mfa/");
const hashed = (text: string) => createHash("sha256").update(`maple-admin|${text}`).digest("hex").slice(0, 32); // counters hold no address and no session

export type AdminEdge = Pick<ApiConfig, "adminOrigin" | "trustedIpHeader" | "adminIpAllowlist">;

export function adminGate(deps: AdminDeps, services: Pick<ApiServices, "pool">, edge: AdminEdge): MiddlewareHandler<{ Variables: ApiVariables }> {
  const gone = () => new AppError("NOT_FOUND", "Not found");
  const count = async (c: AdminCtx, limit: SharedLimit, subject: string) => {
    const retry = await hitSharedLimit({ pool: services.pool, onError: (err) => c.get("log")?.error("admin.limit_failed", { err }) }, limit, hashed(subject));
    if (retry !== null) throw new AppError("RATE_LIMITED", "Too many requests. Wait a moment, then try again.", { retry_after_s: retry });
  };
  const once = adminWriteOnce(deps, adminActorOf(deps, edge.trustedIpHeader));
  return async (c, next) => {
    // 09 §1: the console has its own host and cookie. A code typed on the customer site would leave an ADMIN cookie
    // there, so writes from any other origin find nothing. Browsers always send Origin on writes.
    if (edge.adminOrigin && c.req.method !== "GET" && c.req.header("origin") !== edge.adminOrigin) throw gone();
    // The same address the audit log records: our edge's header or our web server's word, never X-Forwarded-For.
    const address = clientIp(c, edge.trustedIpHeader);
    if (edge.adminIpAllowlist.length > 0 && !ipAllowed(edge.adminIpAllowlist, address)) throw gone();
    const session = c.get("session");
    const sessionHash = c.get("sessionHash");
    if (!session || !sessionHash || session.kind === "DEVICE") throw gone();
    const role = beforeSecondStep(c.req.path) ? await loadStaffRole(deps, session.userId)
      : sessionMayUseAdmin(deps, session.kind) ? await loadAdminRole(deps, session.userId) : null;
    if (!role) throw gone();
    if (SECOND_STEP.has(c.req.path)) {
      await count(c, SECOND_STEP_TRIES, sessionHash);
      const visitor = visitorOf(c, edge.trustedIpHeader) ?? address; // a whole IPv6 home network counts as one
      if (visitor) await count(c, SECOND_STEP_TRIES_PER_ADDRESS, visitor);
    } else await count(c, ADMIN_REQUESTS, sessionHash);
    const { write, replay } = await once.begin(c, { userId: session.userId, role });
    if (replay) return replay;
    await next();
    if (write) await once.end(c, write);
    c.header("Cache-Control", "no-store");
  };
}
