// Menu spreadsheet upload (specs/02 §5.2, §12): the raw file as the request body, like report photos (one file, no form).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { MENU_CSV_MAX_BYTES, MenuCsvImportResponse } from "@maple/contracts";
import { importMenuCsv } from "@maple/core";
import { bodyLimit } from "hono/body-limit";
import { sendError, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

const PATH = /^\/v1\/merchant\/stores\/[0-9a-f-]{36}\/menu\/import\/csv$/;
export const isMenuUpload = (method: string, path: string): boolean => method === "POST" && PATH.test(path);
export const menuUploadLimit = bodyLimit({ maxSize: MENU_CSV_MAX_BYTES, onError: (c) => sendError(c, "PAYLOAD_TOO_LARGE", "A menu file can be 2 MB at most") });

export function merchantMenuImportRoutes(app: OpenAPIHono<{ Variables: ApiVariables }>, services: ApiServices): void {
  app.openapi(createRoute({
    method: "post", path: "/v1/merchant/stores/{id}/menu/import/csv", tags: ["merchant-menu"],
    request: { params: z.object({ id: z.uuid() }), body: { required: true, content: { "application/octet-stream": { schema: z.string().openapi({ type: "string", format: "binary" }) } } } },
    responses: { 200: { description: "Good rows are in the draft; bad ones are listed", content: { "application/json": { schema: MenuCsvImportResponse } } } },
  }), async (c) => c.json(await importMenuCsv(services, c.get("merchant").actor, {
    storeId: c.req.valid("param").id, read: async () => new Uint8Array(await c.req.arrayBuffer()),
  }), 200));
}
