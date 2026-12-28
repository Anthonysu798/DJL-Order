// The customer's own account (07 UX-008): /v1/me/*. Any personal web session works (someone who runs a restaurant is a
// customer too); a shared counter tablet never does. Everything is the caller's own data under RLS and never cached.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AccountAddresses, AccountOrders, AccountOrdersQuery, AccountView, AddAddressBody, AddAddressResult, AppError, ConnectBody, ConnectResult, DeletionResult, SetMarketingBody, WebReorderResult,
} from "@maple/contracts";
import {
  addToAddressBook, connectAssistant, editAddress, exportAccount, getAccount, isReviewer, listAddressBook, listMyOrders, makeDefaultAddress, readMyCredits, readMyInvite, removeFromAddressBook, reorder, requestDeletion, setMarketingConsent, type ActiveSession,
} from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["account"];
const PAGE_SIZE = 10;
const byId = z.object({ id: z.uuid() });

export function person(c: { get(k: "session"): ApiVariables["session"] }): ActiveSession {
  const session = c.get("session");
  if (!session || session.kind === "DEVICE") throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
  return session;
}

export function accountRoutes(app: App, services: ApiServices): void {
  const deps = services.commerce;
  for (const path of ["/v1/me", "/v1/me/*"]) {
    app.use(path, async (c, next) => {
      await next();
      c.header("Cache-Control", "no-store");
    });
  }

  app.openapi(createRoute({ method: "get", path: "/v1/me", tags, responses: { 200: { description: "The signed-in person", ...json(AccountView) } } }),
    async (c) => c.json(await getAccount(deps, person(c).userId), 200));

  // 06 §11: hands the signed-in person to the service that gives ChatGPT and Claude their token.
  app.openapi(createRoute({ method: "post", path: "/v1/me/connect", tags, request: { body: json(ConnectBody) },
    responses: { 200: { description: "Where to go on: always the sign-in service's own address", ...json(ConnectResult) } } }),
  async (c) => {
    const s = person(c);
    return c.json(await connectAssistant({ pool: services.pool, clock: services.clock, linker: services.accountLinker }, s.userId, s.recentAuthAt, c.req.valid("json").external_auth_id), 200);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/me/orders", tags, request: { query: AccountOrdersQuery },
    responses: { 200: { description: "Their orders, newest first", ...json(AccountOrders) } } }),
  async (c) => c.json(await listMyOrders(deps, person(c).userId, { cursor: c.req.valid("query").cursor, pageSize: PAGE_SIZE }), 200));

  app.openapi(createRoute({ method: "get", path: "/v1/me/addresses", tags, responses: { 200: { description: "Saved addresses", ...json(AccountAddresses) } } }),
    async (c) => c.json({ addresses: await listAddressBook(deps, person(c).userId) }, 200));

  app.openapi(createRoute({ method: "post", path: "/v1/me/addresses", tags, request: { body: json(AddAddressBody) },
    responses: { 201: { description: "Address checked and saved", ...json(AddAddressResult) } } }),
  async (c) => c.json(await addToAddressBook(deps, person(c).userId, c.req.valid("json")), 201));

  app.openapi(createRoute({ method: "put", path: "/v1/me/addresses/{id}", tags, request: { params: byId, body: json(AddAddressBody) },
    responses: { 200: { description: "Address checked again and changed", ...json(AddAddressResult) } } }),
  async (c) => c.json(await editAddress(deps, person(c).userId, c.req.valid("param").id, c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/me/addresses/{id}/default", tags, request: { params: byId },
    responses: { 204: { description: "Offered first from now on" } } }),
  async (c) => {
    await makeDefaultAddress(deps, person(c).userId, c.req.valid("param").id);
    return c.body(null, 204);
  });

  // 06 §5.12 on the website: a new cart from today's menu and prices, with what changed since.
  app.openapi(createRoute({ method: "post", path: "/v1/me/orders/{id}/reorder", tags, request: { params: byId },
    responses: { 200: { description: "Cart with today's prices, and what changed", ...json(WebReorderResult) } } }),
  async (c) => {
    const { userId } = person(c);
    return c.json(await reorder(deps, {
      userId, orderId: c.req.valid("param").id, channel: "WEB", idempotencyKey: idempotencyKey(c), reviewer: await isReviewer(deps, userId, deps.clock.now()),
    }), 200);
  });

  app.openapi(createRoute({ method: "delete", path: "/v1/me/addresses/{id}", tags, request: { params: byId },
    responses: { 204: { description: "Address removed" } } }),
  async (c) => {
    await removeFromAddressBook(deps, person(c).userId, c.req.valid("param").id);
    return c.body(null, 204);
  });

  app.openapi(createRoute({ method: "put", path: "/v1/me/marketing", tags, request: { body: json(SetMarketingBody) },
    responses: { 204: { description: "Choice saved with proof (CASL)" } } }),
  async (c) => {
    await setMarketingConsent(deps, person(c).userId, c.req.valid("json"));
    return c.body(null, 204);
  });

  // POST, not GET: it needs the CSRF token, so no other site or link can start a download of someone's data.
  app.openapi(createRoute({ method: "post", path: "/v1/me/export", tags,
    responses: { 200: { description: "A copy of their data", ...json(z.record(z.string(), z.unknown())) } } }),
  async (c) => {
    const s = person(c);
    const copy = await exportAccount(deps, s.userId, s.recentAuthAt); // refuses first when the sign-in is old
    const g = services.growth;
    return c.json({ ...copy, ...(g ? { credits: await readMyCredits(g, s.userId), invitations: await readMyInvite(g, s.userId) } : {}) }, 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/me/deletion", tags,
    responses: { 200: { description: "Deletion requested (or already was)", ...json(DeletionResult) } } }),
  async (c) => {
    const s = person(c);
    return c.json(await requestDeletion(deps, s.userId, s.recentAuthAt), 200);
  });
}
