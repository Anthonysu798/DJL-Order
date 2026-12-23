// A restaurant's disputed charges, and the record of one it can print for the bank (specs/04 §8, 08 §8).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { DisputeRecord, StoreDisputes } from "@maple/contracts";
import { listDisputes, readDisputeRecord } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const StoreParam = z.object({ id: z.uuid() });
const path = "/v1/merchant/stores/{id}/disputes";

export function merchantDisputeRoutes(app: App, services: ApiServices): void {
  app.openapi(createRoute({ method: "get", path, tags: ["merchant"], request: { params: StoreParam }, responses: { 200: { description: "Disputed charges", content: { "application/json": { schema: StoreDisputes } } } } }),
    async (c) => c.json(await listDisputes(services.commerce, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({
    method: "get", path: `${path}/{order_id}`, tags: ["merchant"], request: { params: StoreParam.extend({ order_id: z.uuid() }) },
    responses: { 200: { description: "The order's record for the bank", content: { "application/json": { schema: DisputeRecord } } } },
  }), async (c) => {
    const { id, order_id: orderId } = c.req.valid("param");
    c.header("Cache-Control", "private, no-store");
    return c.json(await readDisputeRecord(services.commerce, c.get("merchant").actor, id, orderId), 200);
  });
}
