// Order screens and the store tablet (08 §4.4, §7a, §10; MRC-013). Setting up a tablet swaps this browser's session for
// one that acts for the store with staff rights only.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, DeviceRegistered, HeartbeatBody, RegisterDeviceBody, StoreDevices } from "@maple/contracts";
import { deviceHeartbeat, listDevices, registerDevice, revokeDevice, setUpStoreTablet } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { setSessionCookies } from "../http/sessionCookies.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const DeviceParam = StoreParam.extend({ device_id: z.uuid() });
const path = "/v1/merchant/stores/{id}/devices";

export function merchantDeviceRoutes(app: App, services: ApiServices): void {
  const list = { 200: { description: "Screens receiving this store's orders", ...json(StoreDevices) } };
  const registered = { 200: { description: "Registered", ...json(DeviceRegistered) } };

  app.openapi(createRoute({ method: "get", path, tags: ["merchant"], request: { params: StoreParam }, responses: list }),
    async (c) => c.json(await listDevices(services, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path, tags: ["merchant"], request: { params: StoreParam, body: json(RegisterDeviceBody) }, responses: registered }),
    async (c) => c.json(await registerDevice(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json").label), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/merchant/stores/{id}/tablet", tags: ["merchant"], request: { params: StoreParam, body: json(RegisterDeviceBody) }, responses: registered }),
    async (c) => {
      const endSessionHash = c.get("sessionHash");
      if (!endSessionHash) throw new AppError("SIGN_IN_REQUIRED", "Sign in to continue");
      const r = await setUpStoreTablet(services, services.policy, c.get("merchant").actor, { storeId: c.req.valid("param").id, label: c.req.valid("json").label, endSessionHash, recentAuthAt: c.get("session")?.recentAuthAt ?? null });
      setSessionCookies(c, services, r, "Lax");
      return c.json({ device_id: r.deviceId }, 200);
    });

  app.openapi(createRoute({ method: "post", path: `${path}/{device_id}/heartbeat`, tags: ["merchant"], request: { params: DeviceParam, body: json(HeartbeatBody) }, responses: { 204: { description: "Noted" } } }),
    async (c) => {
      const p = c.req.valid("param");
      await deviceHeartbeat(services, c.get("merchant").actor, p.id, p.device_id, c.req.valid("json").on_shift);
      return c.body(null, 204);
    });

  app.openapi(createRoute({ method: "delete", path: `${path}/{device_id}`, tags: ["merchant"], request: { params: DeviceParam }, responses: list }),
    async (c) => { const p = c.req.valid("param"); return c.json(await revokeDevice(services, c.get("merchant").actor, p.id, p.device_id), 200); });
}
