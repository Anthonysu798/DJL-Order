// Restaurants' own drivers (05 §5, 08 §4.5): the list in Settings (MANAGER+ to change), and on the board "Assign driver"
// and closing a delivery the driver could not. Registered by merchantOrderRoutes, behind the /v1/merchant/* session.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AddDriverBody, AssignDriverBody, BoardOrder, ConfirmDriverBody, DeliveryResultBody, DriverCodeSent, DriversResponse, StoreDriver,
} from "@maple/contracts";
import { addDriver, assignDriver, closeDelivery, confirmDriver, listDrivers, removeDriver, resendDriverCode } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const DriverParam = z.object({ id: z.uuid(), driver_id: z.uuid() });
const base = "/v1/merchant/stores/{id}/drivers";
const tags = ["merchant-drivers"];

export function merchantDriverRoutes(app: App, services: ApiServices): void {
  const actor = (c: { get(k: "merchant"): ApiVariables["merchant"] }) => c.get("merchant").actor;

  app.openapi(createRoute({ method: "get", path: base, tags, request: { params: StoreParam }, responses: { 200: { description: "Drivers (STAFF+)", ...json(DriversResponse) } } }),
    async (c) => c.json(await listDrivers(services, actor(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: base, tags, request: { params: StoreParam, body: json(AddDriverBody) },
    responses: { 201: { description: "Driver added; a code was texted to them (MANAGER+)", ...json(DriverCodeSent) } } }),
  async (c) => c.json(await addDriver(services, actor(c), c.req.valid("param").id, c.req.valid("json")), 201));

  app.openapi(createRoute({ method: "post", path: `${base}/{driver_id}/code`, tags, request: { params: DriverParam }, responses: { 200: { description: "New code texted", ...json(DriverCodeSent) } } }),
    async (c) => { const p = c.req.valid("param"); return c.json(await resendDriverCode(services, actor(c), p.id, p.driver_id), 200); });

  app.openapi(createRoute({ method: "post", path: `${base}/{driver_id}/confirm`, tags, request: { params: DriverParam, body: json(ConfirmDriverBody) },
    responses: { 200: { description: "Number confirmed", ...json(StoreDriver) } } }),
  async (c) => {
    const p = c.req.valid("param");
    const b = c.req.valid("json");
    return c.json(await confirmDriver(services, actor(c), { storeId: p.id, driverId: p.driver_id, challengeId: b.challenge_id, code: b.code }), 200);
  });

  app.openapi(createRoute({ method: "delete", path: `${base}/{driver_id}`, tags, request: { params: DriverParam },
    responses: { 200: { description: "Removed (history is kept)", ...json(z.object({ removed: z.literal(true) })) } } }),
  async (c) => { const p = c.req.valid("param"); return c.json(await removeDriver(services, actor(c), p.id, p.driver_id), 200); });

  const orderPost = <B extends z.ZodType>(path: string, body: B) => createRoute({
    method: "post", path: `/v1/merchant/orders/{id}/${path}`, tags: ["merchant-orders"], request: { params: StoreParam, body: json(body) },
    responses: { 200: { description: "Order", ...json(BoardOrder) } },
  });
  app.openapi(orderPost("assign-driver", AssignDriverBody), async (c) => {
    const b = c.req.valid("json");
    const deps = { pool: services.pool, clock: services.clock, tokenPepper: services.commerce.tokenPepper };
    return c.json(await assignDriver(deps, actor(c), { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, driverId: b.driver_id }), 200);
  });
  app.openapi(orderPost("delivery-result", DeliveryResultBody), async (c) => {
    const b = c.req.valid("json");
    return c.json(await closeDelivery(services, actor(c), { orderId: c.req.valid("param").id, expectedVersion: b.expected_version, result: b.result }), 200);
  });
}
