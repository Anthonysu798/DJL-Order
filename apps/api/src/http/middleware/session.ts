// Resolves the web session cookie (SEC-013) and, for /v1/merchant/*, the caller's memberships (08 §2).
import { AppError } from "@maple/contracts";
import { asStoreTablet, loadMerchantAccess, resolveSession, tabletStore, type ActiveSession, type MerchantAccess } from "@maple/core";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { BACKGROUND_HEADER } from "../sessionDevice.ts";
import type { ApiServices } from "../services.ts";
import { SESSION_COOKIE } from "./csrf.ts";
import type { ApiVariables } from "./requestContext.ts";

export interface SessionVariables {
  session: ActiveSession | null;
  sessionHash: string | null;
  merchant: MerchantAccess;
}
type Env = { Variables: ApiVariables };

export function sessionContext(services: ApiServices): MiddlewareHandler<Env> {
  return async (c, next) => {
    const hash = services.hashSession(getCookie(c, SESSION_COOKIE));
    c.set("sessionHash", hash);
    // 09 §1: a page that polls by itself says so; such a request is answered but never keeps an ADMIN session from going idle.
    const background = c.req.header(BACKGROUND_HEADER) === "1";
    c.set("session", hash ? await resolveSession(services, services.policy, hash, { background }) : null);
    return next();
  };
}

/** Merchant routes need a merchant (or device) session; the access list becomes the actor for every use case. */
export function requireMerchant(services: ApiServices): MiddlewareHandler<Env> {
  return async (c, next) => {
    const session = c.get("session");
    if (!session || (session.kind !== "MERCHANT" && session.kind !== "DEVICE")) throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
    const access = await loadMerchantAccess(services.pool, session.userId);
    if (session.kind === "MERCHANT") {
      c.set("merchant", access);
      return next();
    }
    // 08 §7a: a store tablet acts for its own store with STAFF rights only, until someone takes it away (review L5).
    const storeId = await tabletStore(services.pool, access, session.deviceId);
    if (!storeId) throw new AppError("SIGN_IN_REQUIRED", "This tablet was signed out. Set it up again.");
    c.set("merchant", asStoreTablet(access, storeId));
    return next();
  };
}

/** The signed-in customer, or null. A store tablet is never one: it must not see or add to its manager's account (08 §7a). */
export function customerId(c: { get(key: "session"): ApiVariables["session"] }): string | null {
  const session = c.get("session");
  return session && session.kind !== "DEVICE" ? session.userId : null;
}
