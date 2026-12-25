// Who is calling /v1/admin/* (09 §1). Anyone without an active platform role gets 404 — the routes look absent.
import { AppError } from "@maple/contracts";
import { loadAdminRole, sessionMayUseAdmin, type AdminActor, type AdminDeps, type MfaCaller } from "@maple/core";
import type { Context } from "hono";
import { clientIp } from "./clientIp.ts";
import type { ApiVariables } from "./middleware/index.ts";

export type AdminCtx = Context<{ Variables: ApiVariables }>;
export type ActorOf = (c: AdminCtx) => Promise<AdminActor>;

/** The signed-in person before the second factor. A shared counter tablet never counts. */
export function mfaCaller(c: AdminCtx, trustedIpHeader: string | null): MfaCaller & { sessionHash: string } {
  const session = c.get("session");
  const sessionHash = c.get("sessionHash");
  if (!session || !sessionHash || session.kind === "DEVICE") throw new AppError("NOT_FOUND", "Not found");
  return {
    userId: session.userId, requestId: c.get("requestId"), ip: clientIp(c, trustedIpHeader), recentAuthAt: session.recentAuthAt, sessionKind: session.kind, sessionHash,
    userAgent: c.req.header("user-agent") ?? null,
  };
}

export function adminActorOf(deps: AdminDeps, trustedIpHeader: string | null): ActorOf {
  return async (c) => {
    const session = c.get("session");
    // Outside local/ci only an ADMIN session (opened by a TOTP code) counts; anything else sees 404 like a non-admin.
    const role = session && sessionMayUseAdmin(deps, session.kind) ? await loadAdminRole(deps, session.userId) : null;
    if (!session || !role) throw new AppError("NOT_FOUND", "Not found");
    return { userId: session.userId, role, requestId: c.get("requestId"), ip: clientIp(c, trustedIpHeader), recentAuthAt: session.recentAuthAt };
  };
}
