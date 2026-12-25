// Dish photos (specs/02 §5.1a, §12, CAT-016). A manager sends the raw file as the request body, one per request, and gets
// the address of the cleaned copy. The team sees its own photos in the dashboard at once; anyone else can fetch one only
// while it is on a menu customers see. Either way it is a plain JPEG that can't run anything.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { MENU_IMAGE_MAX_BYTES, MenuImageUploadResponse } from "@maple/contracts";
import { addMenuImage, readMenuImage, readOwnMenuImage } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import { readUpload } from "../http/uploadBody.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const UPLOAD = /^\/v1\/merchant\/stores\/[0-9a-f-]{36}\/menu\/images$/;
/** http/app.ts leaves this path without the usual limit: the 10 MB one is applied where the file is read. */
export const isMenuImageUpload = (method: string, path: string): boolean => method === "POST" && UPLOAD.test(path);
const file = z.string().openapi({ type: "string", format: "binary" });
const FileName = z.string().regex(/^[0-9a-f]{64}\.jpg$/);
const jpeg = { "Content-Type": "image/jpeg", "Content-Disposition": "inline; filename=photo.jpg", "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox" };

export function merchantMenuImageRoutes(app: App, services: ApiServices): void {
  // requireMerchant is mounted on /v1/merchant/* by merchantStoreRoutes, which comes first, and addMenuImage reads the
  // file last: no session, another restaurant's store or too many uploads are answered before a byte of it is read.
  app.openapi(createRoute({
    method: "post", path: "/v1/merchant/stores/{id}/menu/images", tags: ["merchant-menu"],
    request: { params: z.object({ id: z.uuid() }), body: { required: true, content: { "application/octet-stream": { schema: file } } } },
    responses: { 200: { description: "The photo is stored; put its address on a menu item", content: { "application/json": { schema: MenuImageUploadResponse } } } },
  }), async (c) => c.json(await addMenuImage(services, c.get("merchant").actor, {
    storeId: c.req.valid("param").id, read: () => readUpload(c, MENU_IMAGE_MAX_BYTES, "A photo can be 10 MB at most"),
  }), 200));

  app.openapi(createRoute({
    method: "get", path: "/v1/merchant/stores/{id}/menu/images/{file}", tags: ["merchant-menu"],
    request: { params: z.object({ id: z.uuid(), file: FileName }) },
    responses: { 200: { description: "One of the store's own photos, for its dashboard", content: { "image/jpeg": { schema: file } } } },
  }), async (c) => {
    const { id, file: name } = c.req.valid("param");
    const photo = await readOwnMenuImage(services, c.get("merchant").actor, { storeId: id, sha256: name.slice(0, 64) });
    return c.body(new Uint8Array(photo), 200, { ...jpeg, "Cache-Control": "private, max-age=3600" });
  });
}

export function menuImageRoutes(app: App, services: ApiServices): void {
  app.openapi(createRoute({
    method: "get", path: "/v1/menu-images/{file}", tags: ["catalog"],
    request: { params: z.object({ file: FileName }) },
    responses: { 200: { description: "A dish photo on a published menu", content: { "image/jpeg": { schema: file } } } },
  }), async (c) => {
    const photo = await readMenuImage(services, c.req.valid("param").file.slice(0, 64));
    // The name is the content's hash, so it can be kept for good; a CDN in front makes most reads never reach us.
    return c.body(new Uint8Array(photo), 200, { ...jpeg, "Cache-Control": "public, max-age=31536000, immutable", "Cross-Origin-Resource-Policy": "cross-origin" });
  });
}
