// Photos for a problem report (07 UX-009, SEC-073): the raw file as the request body, one per request. The answer says
// nothing about the picture. Staff read them back as plain JPEGs that can't run anything.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError } from "@maple/contracts";
import { addReportPhoto, readReportPhoto, type AdminDeps } from "@maple/core";
import { bodyLimit } from "hono/body-limit";
import type { ActorOf } from "../http/adminActor.ts";
import { customerId, sendError, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_PATH = /^\/v1\/orders\/[0-9a-f-]{36}\/track\/issues\/[0-9a-f-]{36}\/photos$/;
export const isPhotoUpload = (method: string, path: string): boolean => method === "POST" && PHOTO_PATH.test(path);
/** Only this path takes more than the usual body (http/app.ts). */
export const photoLimit = bodyLimit({ maxSize: MAX_PHOTO_BYTES, onError: (c) => sendError(c, "PAYLOAD_TOO_LARGE", "A photo can be 10 MB at most") });
const file = z.string().openapi({ type: "string", format: "binary" });
const params = z.object({ id: z.uuid(), case: z.uuid() });

export function reportPhotoRoutes(app: App, services: ApiServices, origins: readonly string[]): void {
  app.openapi(createRoute({ method: "post", path: "/v1/orders/{id}/track/issues/{case}/photos", tags: ["orders"],
    request: { params, body: { required: true, content: { "application/octet-stream": { schema: file } } } }, responses: { 204: { description: "Photo added to the report" } } }),
  async (c) => {
    if (!origins.includes(c.req.header("origin") ?? "")) throw new AppError("CSRF_FAILED", "Refresh the page and try again.");
    const { id, case: caseId } = c.req.valid("param");
    await addReportPhoto(services.commerce, services.cleanPhoto, { token: c.req.header("X-Tracking-Token"), sessionUserId: customerId(c) },
      { orderId: id, caseId, key: idempotencyKey(c), read: async () => new Uint8Array(await c.req.arrayBuffer()) });
    return c.body(null, 204);
  });
}

export function adminPhotoRoutes(app: App, deps: AdminDeps & { readonly piiKey: Uint8Array }, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/support/cases/{case}/photos/{id}", tags: ["admin"], request: { params },
    responses: { 200: { description: "One photo of a report", content: { "image/jpeg": { schema: file } } } } }),
  async (c) => {
    const { id, case: caseId } = c.req.valid("param");
    const photo = await readReportPhoto(deps, await actorOf(c), caseId, id);
    return c.body(new Uint8Array(photo), 200, {
      "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "Content-Disposition": "inline; filename=photo.jpg", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin",
    });
  });
}
