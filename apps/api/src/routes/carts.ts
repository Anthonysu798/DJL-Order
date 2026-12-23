// Carts, quotes and checkout creation for the web channel (specs/03 §6). A signed-in user owns their carts; a guest
// proves one cart with `X-Cart-Token` (returned once at creation). Ids the caller cannot see answer 404 (AGENTS §5).
// Every write needs an Idempotency-Key header; cart edits replay by it, quotes are idempotent by content (QUOTE-006).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AppError, CartView, CreateCartBody, CreateCartResponse, CreateCheckoutBody, CreateCheckoutResponse, CreateQuoteBody, QuoteView, UpdateCartBody,
} from "@maple/contracts";
import { cartActor, createCart, createCheckout, createQuote, getCart, updateCart } from "@maple/core";
import type { Context } from "hono";
import { customerId, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["carts"];
const params = z.object({ id: z.uuid() });

export const CART_TOKEN_HEADER = "x-cart-token";
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_.:-]{8,128}$/; // same rule core applies when it stores the key

export function idempotencyKey(c: Ctx): string {
  const key = c.req.header("idempotency-key");
  if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
    throw new AppError("VALIDATION_FAILED", "Idempotency-Key header is required (8–128 of letters, digits, _ . : -)", { fields: [{ path: "Idempotency-Key", code: "required" }] });
  }
  return key;
}

export function cartRoutes(app: App, services: ApiServices): void {
  const deps = services.commerce;
  const actorFor = (c: Ctx, cartId: string) =>
    cartActor(deps, cartId, { userId: customerId(c), cartToken: c.req.header(CART_TOKEN_HEADER) });

  app.openapi(createRoute({ method: "post", path: "/v1/carts", tags, request: { body: json(CreateCartBody) },
    responses: { 201: { description: "New cart (guests also get cart_token, once)", ...json(CreateCartResponse) } } }),
  async (c) => {
    idempotencyKey(c);
    c.header("Cache-Control", "no-store");
    return c.json(await createCart(deps, { body: c.req.valid("json"), channel: "WEB", userId: customerId(c) }), 201);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/carts/{id}", tags, request: { params }, responses: { 200: { description: "Cart", ...json(CartView) } } }),
  async (c) => {
    const { id } = c.req.valid("param");
    return c.json(await getCart(deps, await actorFor(c, id), id), 200);
  });

  app.openapi(createRoute({ method: "patch", path: "/v1/carts/{id}", tags, request: { params, body: json(UpdateCartBody) },
    responses: { 200: { description: "Cart after the operations", ...json(CartView) } } }),
  async (c) => {
    const { id } = c.req.valid("param");
    return c.json(await updateCart(deps, await actorFor(c, id), { cartId: id, body: c.req.valid("json"), idempotencyKey: idempotencyKey(c) }), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/carts/{id}/quotes", tags, request: { params, body: json(CreateQuoteBody) },
    responses: { 200: { description: "Immutable priced quote", ...json(QuoteView) } } }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    return c.json(await createQuote(deps, await actorFor(c, id), { cartId: id, body: c.req.valid("json") }), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/carts/{id}/checkouts", tags, request: { params, body: json(CreateCheckoutBody) },
    responses: { 201: { description: "Checkout link; the one-time key rides in the URL fragment", ...json(CreateCheckoutResponse) } } }),
  async (c) => {
    idempotencyKey(c);
    const { id } = c.req.valid("param");
    c.header("Cache-Control", "no-store");
    return c.json(await createCheckout(deps, await actorFor(c, id), c.req.valid("json")), 201);
  });
}
