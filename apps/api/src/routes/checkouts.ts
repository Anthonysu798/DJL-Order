// The checkout page's API (specs/03 §5.1–5.2, §6). The one-time link key is exchanged for an httpOnly cookie scoped to
// this checkout: its API path, and its page, so the server can draw the order (07 §6). Every later call is authorized
// only by that cookie (→ a guest actor for one cart).
// Unsafe methods also need an allowed Origin: the cookie is SameSite=Lax, this closes the remaining CSRF gap.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, CheckoutAddressBody, CheckoutContactBody, CheckoutCutleryBody, CheckoutReview, CheckoutTipBody, OpenCheckoutBody, PayCheckoutResponse, RefreshCheckoutResponse } from "@maple/contracts";
import {
  abandonCheckout, CHECKOUT_PAGE_SESSION_MS, checkoutActor, getCheckoutReview, openCheckoutSession, payCheckout, refreshCheckout, resumeCheckoutSession, setCheckoutAddress, setCheckoutContact, setCheckoutCutlery, type OpenedCheckout,
} from "@maple/core";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { customerId, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["checkout"];
const params = z.object({ id: z.uuid() });
const review = { 200: { description: "Checkout review", ...json(CheckoutReview) } };

const cookieName = (checkoutId: string) => `maple_chk_${checkoutId.replaceAll("-", "")}`;
const cookiePaths = (checkoutId: string) => [`/v1/checkouts/${checkoutId}`, `/c/${checkoutId}`];

function sameOriginWrites(origins: readonly string[]): MiddlewareHandler<{ Variables: ApiVariables }> {
  return async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD" && !origins.includes(c.req.header("origin") ?? "")) {
      throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    }
    return next();
  };
}

export function checkoutRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  const deps = services.commerce;
  const startPage = (c: Ctx, id: string, opened: OpenedCheckout) => {
    for (const path of cookiePaths(id)) setCookie(c, cookieName(id), opened.sessionToken, {
      path, httpOnly: true, secure: services.secureCookies, sameSite: "Lax", maxAge: Math.floor(CHECKOUT_PAGE_SESSION_MS / 1000) + 15 * 60,
    });
    return c.json(opened.review, 200);
  };
  const actor = (c: Ctx, id: string) => checkoutActor(deps, id, getCookie(c, cookieName(id)));
  app.use("/v1/checkouts/*", sameOriginWrites(origins));
  app.use("/v1/checkouts/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  });

  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/session", tags, request: { params, body: json(OpenCheckoutBody) }, responses: review }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return startPage(c, id, await openCheckoutSession(deps, id, c.req.valid("json").key));
  });

  // EC-061: the link was used on another device; the order's owner continues here once signed in.
  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/resume", tags, request: { params }, responses: review }), async (c) => {
    const { id } = c.req.valid("param");
    const userId = customerId(c);
    if (!userId) throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
    return startPage(c, id, await resumeCheckoutSession(deps, id, userId));
  });

  app.openapi(createRoute({ method: "get", path: "/v1/checkouts/{id}", tags, request: { params }, responses: review }), async (c) => {
    const { id } = c.req.valid("param");
    return c.json(await getCheckoutReview(deps, await actor(c, id), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/contact", tags, request: { params, body: json(CheckoutContactBody) }, responses: review }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await setCheckoutContact(deps, await actor(c, id), id, c.req.valid("json")), 200);
  });

  // S7: no part of the price, so it can change at any time until the order is placed.
  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/cutlery", tags, request: { params, body: json(CheckoutCutleryBody) }, responses: review }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await setCheckoutCutlery(deps, await actor(c, id), id, c.req.valid("json").cutlery), 200);
  });

  const refreshed = { 200: { description: "New quote bound to the checkout, with what changed", ...json(RefreshCheckoutResponse) } };
  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/tip", tags, request: { params, body: json(CheckoutTipBody) }, responses: refreshed }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await refreshCheckout(deps, await actor(c, id), id, c.req.valid("json").tip), 200);
  });

  // 03 §5.2 step 3 (M7): the street address is entered only here, on our page, never in a chat tool (AGENTS §5).
  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/address", tags, request: { params, body: json(CheckoutAddressBody) }, responses: refreshed }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    // "Save" needs the cart owner's own signed-in session, not just the checkout cookie (M7 review M-1).
    return c.json(await setCheckoutAddress(deps, await actor(c, id), id, c.req.valid("json"), customerId(c)), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/refresh", tags, request: { params }, responses: refreshed }), async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await refreshCheckout(deps, await actor(c, id), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/pay", tags, request: { params },
    responses: { 200: { description: "Client secret for the payment form (one session per payment attempt)", ...json(PayCheckoutResponse) } } }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await payCheckout(deps, await actor(c, id), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/checkouts/{id}/abandon", tags, request: { params },
    responses: { 200: { description: "Cart unlocked for editing", ...json(z.object({ cart_id: z.uuid() })) } } }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await abandonCheckout(deps, await actor(c, id), id), 200);
  });
}
