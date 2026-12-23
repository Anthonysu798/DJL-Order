// Merchant menu editor + 86 (specs/02 §12, specs/08 §6). Roles and tenancy are enforced in core; publish needs
// an Idempotency-Key header (AGENTS §5) and a replay answers with the original result.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  AppError, AvailabilityList, AvailabilityRequest, AvailabilityResponse, DraftPatchRequest, DraftResponse, PublishRequest, PublishResponse,
  ValidationReport,
} from "@maple/contracts";
import {
  discardMenuDraft, editMenuDraft, getMenuDraft, listAvailability, publishMenu, setItemAvailability, validateMenuDraft,
} from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const base = "/v1/merchant/stores/{id}";
const route = <M extends "get" | "post" | "patch" | "put" | "delete">(method: M, path: string) => ({ method, path: `${base}${path}`, tags: ["merchant-menu"] });

export function merchantMenuRoutes(app: App, services: ApiServices): void {
  const actor = (c: { get(k: "merchant"): ApiVariables["merchant"] }) => c.get("merchant").actor;

  app.openapi(createRoute({ ...route("get", "/menu/draft"), request: { params }, responses: { 200: { description: "Draft", ...json(DraftResponse) } } }),
    async (c) => c.json(await getMenuDraft(services, actor(c), { storeId: c.req.valid("param").id }), 200));

  app.openapi(createRoute({ ...route("patch", "/menu/draft"), request: { params, body: json(DraftPatchRequest) }, responses: { 200: { description: "Draft", ...json(DraftResponse) } } }),
    async (c) => c.json(await editMenuDraft(services, actor(c), { storeId: c.req.valid("param").id, request: c.req.valid("json") }), 200));

  app.openapi(createRoute({ ...route("delete", "/menu/draft"), request: { params }, responses: { 200: { description: "Discarded", ...json(z.object({ discarded: z.literal(true) })) } } }),
    async (c) => c.json(await discardMenuDraft(services, actor(c), { storeId: c.req.valid("param").id }), 200));

  app.openapi(createRoute({ ...route("post", "/menu/draft/validate"), request: { params }, responses: { 200: { description: "Report", ...json(ValidationReport) } } }),
    async (c) => c.json(await validateMenuDraft(services, actor(c), { storeId: c.req.valid("param").id }), 200));

  app.openapi(createRoute({ ...route("post", "/menu/publish"), request: { params, body: json(PublishRequest) }, responses: { 200: { description: "Published", ...json(PublishResponse) } } }),
    async (c) => {
      const key = c.req.header("idempotency-key");
      if (!key) throw new AppError("VALIDATION_FAILED", "Idempotency-Key header is required", { fields: [{ path: "Idempotency-Key", code: "required" }] });
      const r = await publishMenu(services, actor(c), { storeId: c.req.valid("param").id, idempotencyKey: key, request: c.req.valid("json") });
      if (r.replayed) c.header("Idempotent-Replayed", "true");
      return c.json(r.body, 200);
    });

  app.openapi(createRoute({ ...route("get", "/availability"), request: { params }, responses: { 200: { description: "Sold-out list", ...json(AvailabilityList) } } }),
    async (c) => c.json(await listAvailability(services, actor(c), { storeId: c.req.valid("param").id }), 200));

  app.openapi(createRoute({ ...route("put", "/availability"), request: { params, body: json(AvailabilityRequest) }, responses: { 200: { description: "Updated", ...json(AvailabilityResponse) } } }),
    async (c) => c.json(await setItemAvailability(services, actor(c), { storeId: c.req.valid("param").id, request: c.req.valid("json") }), 200));
}
