// Merchant dashboard: me, store view, busy/pause/resume, settings, hours (specs/08 §5, §7, §10; 02 §12).
// Every route runs with the caller's memberships as actor; tenancy and roles are enforced in core + RLS.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AddAlertPhoneBody, AlertPhoneCodeSent, AlertPhoneId, AlertPhones, BusyRequest, ConfirmAlertPhoneBody, DeliverySettings, DeliverySettingsBody, HoursBody, MeResponse, PauseRequest, StoreSettingsPatch, StoreView } from "@maple/contracts";
import { confirmAlertPhone, getDeliverySettings, getStore, listAlertPhones, pauseStore, removeAlertPhone, replaceHours, resumeStore, sendAlertPhoneCode, setBusy, updateDeliverySettings, updateStoreSettings } from "@maple/core";
import { requireMerchant, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { storeSafetyRoutes } from "./storeSafety.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const ok = { 200: { description: "Store", ...json(StoreView) } };

export function merchantStoreRoutes(app: App, services: ApiServices): void {
  app.use("/v1/merchant/*", requireMerchant(services));

  app.openapi(createRoute({ method: "get", path: "/v1/merchant/me", tags: ["merchant"], responses: { 200: { description: "Me", ...json(MeResponse) } } }),
    (c) => {
      const m = c.get("merchant");
      const session = c.get("session");
      return c.json({
        user: { id: m.user.id, display_name: m.user.displayName, locale: m.user.locale },
        merchants: m.merchants.map((x) => ({ id: x.id, name: x.name, role: x.role })),
        stores: m.stores.map((s) => ({ id: s.id, slug: s.slug, name: s.name, city: s.city, status: s.status, role: s.role })),
        recent_auth_at: (session?.recentAuthAt ?? new Date(0)).toISOString(),
      }, 200);
    });

  app.openapi(createRoute({ method: "get", path: "/v1/merchant/stores/{id}", tags: ["merchant"], request: { params: StoreParam }, responses: ok }),
    async (c) => c.json(await getStore(services, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/merchant/stores/{id}/busy", tags: ["merchant"], request: { params: StoreParam, body: json(BusyRequest) }, responses: ok }),
    async (c) => c.json(await setBusy(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json").extra_minutes), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/merchant/stores/{id}/pause", tags: ["merchant"], request: { params: StoreParam, body: json(PauseRequest) }, responses: ok }),
    async (c) => {
      const body = c.req.valid("json");
      return c.json(await pauseStore(services, c.get("merchant").actor, c.req.valid("param").id, { minutes: body.minutes, untilResume: body.until_resume }), 200);
    });

  app.openapi(createRoute({ method: "put", path: "/v1/merchant/stores/{id}/resume", tags: ["merchant"], request: { params: StoreParam }, responses: ok }),
    async (c) => c.json(await resumeStore(services, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "patch", path: "/v1/merchant/stores/{id}/settings", tags: ["merchant"], request: { params: StoreParam, body: json(StoreSettingsPatch) }, responses: ok }),
    async (c) => c.json(await updateStoreSettings(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/merchant/stores/{id}/hours", tags: ["merchant"], request: { params: StoreParam, body: json(HoursBody) }, responses: ok }),
    async (c) => c.json(await replaceHours(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json")), 200));

  const delivery = { path: "/v1/merchant/stores/{id}/delivery", tags: ["merchant"], responses: { 200: { description: "How the store delivers", ...json(DeliverySettings) } } };
  app.openapi(createRoute({ ...delivery, method: "get", request: { params: StoreParam } }),
    async (c) => c.json(await getDeliverySettings(services, c.get("merchant").actor, c.req.valid("param").id), 200));
  app.openapi(createRoute({ ...delivery, method: "put", request: { params: StoreParam, body: json(DeliverySettingsBody) } }),
    async (c) => c.json(await updateDeliverySettings(services, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json")), 200));

  alertPhoneRoutes(app, services);
  storeSafetyRoutes(app, services);
}

/** Who gets the store's urgent texts (08 §6, MRC-009). MANAGER+; numbers come back as their last four digits. */
function alertPhoneRoutes(app: App, services: ApiServices): void {
  const path = "/v1/merchant/stores/{id}/alert-phones";
  const deps = { ...services.commerce, crypto: services.crypto, policy: services.policy, phoneCodes: services.phoneCodes };
  const phones = { 200: { description: "Alert numbers", ...json(AlertPhones) } };
  app.openapi(createRoute({ method: "get", path, tags: ["merchant"], request: { params: StoreParam }, responses: phones }),
    async (c) => c.json(await listAlertPhones(services.commerce, c.get("merchant").actor, c.req.valid("param").id), 200));
  app.openapi(createRoute({ method: "post", path, tags: ["merchant"], request: { params: StoreParam, body: json(AddAlertPhoneBody) }, responses: { 200: { description: "A code is on its way to the number", ...json(AlertPhoneCodeSent) } } }),
    async (c) => {
      const m = c.get("merchant");
      return c.json(await sendAlertPhoneCode(deps, m.actor, c.req.valid("param").id, c.req.valid("json").phone_e164, m.user.locale), 200);
    });
  app.openapi(createRoute({ method: "post", path: `${path}/confirm`, tags: ["merchant"], request: { params: StoreParam, body: json(ConfirmAlertPhoneBody) }, responses: phones }),
    async (c) => c.json(await confirmAlertPhone(deps, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("json")), 200));
  app.openapi(createRoute({ method: "delete", path: `${path}/{phone_id}`, tags: ["merchant"], request: { params: z.object({ id: z.uuid(), phone_id: AlertPhoneId }) }, responses: phones }),
    async (c) => { const p = c.req.valid("param"); return c.json(await removeAlertPhone(services.commerce, c.get("merchant").actor, p.id, p.phone_id), 200); });
}
