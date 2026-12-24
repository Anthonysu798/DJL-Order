// The restaurant's own courier account (M11 plan §4.6): Settings → Couriers (an OWNER with a recent sign-in changes it,
// MANAGER+ may look) and "Book anyway" on the board (MANAGER+). Registered by merchantOrderRoutes, behind the
// /v1/merchant/* session. Keys are written on the app_system pool and never come back in an answer.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, BoardOrder, BookCourierBody, ConnectCourierBody, CourierUpdatesBody, CourierUpdatesSet, StoreCouriers } from "@maple/contracts";
import { bookAnyway, connectCourier, disconnectCourier, getStoreCouriers, recheckCourier, setCourierUpdates, type OwnerStep } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const AccountParam = StoreParam.extend({ account_id: z.uuid() });
const base = "/v1/merchant/stores/{id}/couriers";
const tags = ["merchant-couriers"];
const view = { 200: { description: "Connected courier companies", ...json(StoreCouriers) } };

export function merchantCourierRoutes(app: App, services: ApiServices): void {
  const couriers = () => {
    if (!services.couriers) throw new AppError("PROVIDER_UNAVAILABLE", "Courier accounts are not set up on this server yet");
    return services.couriers;
  };
  const owner = (c: Ctx, storeId: string): OwnerStep => ({ actor: c.get("merchant").actor, storeId, recentAuthAt: c.get("session")?.recentAuthAt ?? null });

  app.openapi(createRoute({ method: "get", path: base, tags, request: { params: StoreParam }, responses: view }),
    async (c) => c.json(await getStoreCouriers(couriers(), c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: base, tags, request: { params: StoreParam, body: json(ConnectCourierBody) }, responses: view }),
    async (c) => c.json(await connectCourier(couriers(), owner(c, c.req.valid("param").id), c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "post", path: `${base}/{account_id}/check`, tags, request: { params: AccountParam }, responses: view }),
    async (c) => { const p = c.req.valid("param"); return c.json(await recheckCourier(couriers(), owner(c, p.id), p.account_id), 200); });

  app.openapi(createRoute({ method: "delete", path: `${base}/{account_id}`, tags, request: { params: AccountParam }, responses: view }),
    async (c) => { const p = c.req.valid("param"); return c.json(await disconnectCourier(couriers(), owner(c, p.id), p.account_id), 200); });

  app.openapi(createRoute({ method: "put", path: `${base}/{account_id}/updates`, tags, request: { params: AccountParam, body: json(CourierUpdatesBody) },
    responses: { 200: { description: "Live updates set; a password we made is shown this once", ...json(CourierUpdatesSet) } } }),
  async (c) => {
    const p = c.req.valid("param");
    c.header("Cache-Control", "no-store");
    return c.json(await setCourierUpdates(couriers(), owner(c, p.id), p.account_id, c.req.valid("json").signing_key), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/merchant/orders/{id}/book-courier", tags: ["merchant-orders"], request: { params: StoreParam, body: json(BookCourierBody) },
    responses: { 200: { description: "Order", ...json(BoardOrder) } } }),
  async (c) => {
    const b = c.req.valid("json");
    return c.json(await bookAnyway(services, c.get("merchant").actor, { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, priceRiseCents: b.price_rise_cents }), 200);
  });
}
