// The driver's page (05 §5, DLV-016/017). No session: the one-delivery secret from the link's fragment comes in a header,
// so it stays out of URLs, logs and Referer. Writes also need our Origin. Nothing here is ever cached.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, DriverDeliverBody, DriverDeliverResult, DriverDelivery, DriverProblemBody } from "@maple/contracts";
import { driverDelivered, driverPickedUp, driverProblem, getDriverDelivery } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type Env = { Variables: ApiVariables };
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["driver"];
export const DRIVER_HEADER = "X-Driver-Token";
const ok = { 200: { description: "The delivery as it now is", ...json(DriverDelivery) } };

export function driverRoutes(app: OpenAPIHono<Env>, services: ApiServices, origins: readonly string[]): void {
  const token = (c: Context<Env>) => c.req.header(DRIVER_HEADER);
  app.use("/v1/driver/*", async (c, next) => {
    if (c.req.method === "POST" && !origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  });

  app.openapi(createRoute({ method: "get", path: "/v1/driver/delivery", tags, responses: ok }), async (c) => c.json(await getDriverDelivery(services, token(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/driver/delivery/picked-up", tags, responses: ok }), async (c) => c.json(await driverPickedUp(services, token(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/driver/delivery/delivered", tags, request: { body: json(DriverDeliverBody) },
    responses: { 200: { description: "Delivered, or how many tries are left", ...json(DriverDeliverResult) } } }),
  async (c) => c.json(await driverDelivered(services, token(c), c.req.valid("json")), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/driver/delivery/problem", tags, request: { body: json(DriverProblemBody) }, responses: ok }),
    async (c) => c.json(await driverProblem(services, token(c), c.req.valid("json").kind), 200));
}
