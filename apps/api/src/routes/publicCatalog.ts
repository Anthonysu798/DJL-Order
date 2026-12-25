// Anonymous catalog reads: store search (06 §5.1) and a store's public menu (02 §12). Same use cases as the MCP tools.
// Search is POST so postal codes never sit in URLs or access logs (AGENTS §5 privacy).
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, photoHostsFrom, PublicMenuResponse, SearchStoresRequest, SearchStoresResponse } from "@maple/contracts";
import { hitSharedLimit, isReviewer, readPublicMenu, searchStores } from "@maple/core";
import type { Context } from "hono";
import { visitorOf } from "../http/clientIp.ts";
import { customerId, type ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
/** Each new place is a paid lookup (05 §3.2): one visitor can't spend everyone's. */
const SEARCHES_PER_VISITOR = { name: "search.ip", max: 60, windowMs: 60_000 };
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });

/**
 * `photoHosts`: where our restaurant and dish photos are kept (PHOTO_HOSTS, comma separated host names; specs/13 OPS-D05).
 * A photo address anywhere else is sent as null, and with no host set every photo is null (fail closed).
 * TODO(foundation): read PHOTO_HOSTS in config.ts with the rest of the environment and pass it from app.ts.
 */
export function publicCatalogRoutes(app: App, services: ApiServices, trustedIpHeader: string | null,
  photoHosts: readonly string[] = photoHostsFrom(process.env.PHOTO_HOSTS)): void {
  // ADM-012: a signed-in reviewer gets the test stores here too, exactly as their assistant does.
  const reviewer = async (c: Context<{ Variables: ApiVariables }>) =>
    isReviewer(services, customerId(c), services.clock.now());
  app.openapi(createRoute({ method: "post", path: "/v1/search/stores", tags: ["catalog"], request: { body: json(SearchStoresRequest) },
    responses: { 200: { description: "Stores that can take an order", ...json(SearchStoresResponse) } } }),
  async (c) => {
    const visitor = visitorOf(c, trustedIpHeader);
    const wait = visitor ? await hitSharedLimit(services, SEARCHES_PER_VISITOR, services.crypto.destinationHash(visitor).toString("hex")) : null;
    if (wait !== null) throw new AppError("RATE_LIMITED", "Too many searches. Wait a minute and try again.", { retry_after_s: wait });
    return c.json(await searchStores(services, c.req.valid("json"), { reviewMode: await reviewer(c), photoHosts }), 200);
  });

  app.openapi(createRoute({ method: "get", path: "/v1/stores/{slug}/menu", tags: ["catalog"],
    request: { params: z.object({ slug: z.string().regex(/^[a-z0-9-]{2,64}$/) }) },
    responses: { 200: { description: "Public menu", ...json(PublicMenuResponse) } } }),
  async (c) => {
    const menu = await readPublicMenu(services, { slug: c.req.valid("param").slug, now: services.clock.now(), reviewer: await reviewer(c), photoHosts });
    c.header("Vary", "Cookie", { append: true });
    c.header("Cache-Control", c.get("session") ? "private, no-store" : "public, max-age=30");
    return c.json(menu, 200);
  });
}
