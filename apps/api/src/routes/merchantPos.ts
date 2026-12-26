// Settings → Your POS (specs/02 §10.3, §10.5, §10.6, §12): connect Square or Deliverect, choose the location, say what the
// taxes mean, go back to the tablet. Tokens never pass through here. Changes that decide where orders go need the owner and a recent sign-in.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, ChoosePosLocationBody, DeliverectCode, FinishPosLinkBody, PosLinkFinished, PosLinkStart, PosLinkView, PosLocations, PosTaxChoices, PosTaxesView, TillCancelDone } from "@maple/contracts";
import { askForPosSync, bindSquareLocation, finishSquareLink, getPosLink, getPosTaxes, leavePos, listSquareLocations, markCanceledAtTill, setPosTaxes, startDeliverectLink, startSquareLink, type PosLinkDeps, type PosViewDeps } from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const params = z.object({ id: z.uuid() });
const tags = ["merchant-pos"];
const base = "/v1/merchant/stores/{id}/pos";
const view = { 200: { description: "The till link", ...json(PosLinkView) } };

export function merchantPosRoutes(app: App, services: ApiServices): void {
  const actor = (c: Ctx) => c.get("merchant").actor;
  const recent = (c: Ctx) => c.get("session")?.recentAuthAt ?? null;
  const notSetUp = () => new AppError("PROVIDER_UNAVAILABLE", "This till can't be connected right now", { reason: "NOT_SET_UP" });
  const pos = () => { if (!services.pos) throw notSetUp(); return services.pos; };
  const deps = (): PosLinkDeps => { const { square } = pos(); if (!square) throw notSetUp(); return square; };
  const viewDeps = (): PosViewDeps => {
    const { till, square, deliverect } = pos();
    return { pool: till.pool, clock: till.clock, providers: [...(square ? ["SQUARE" as const] : []), ...(deliverect ? ["DELIVERECT" as const] : [])] };
  };

  app.openapi(createRoute({ method: "get", path: base, tags, request: { params }, responses: view }), async (c) => {
    const { id } = c.req.valid("param");
    if (!services.pos) {
      if (!actor(c).roleFor(id)) throw new AppError("NOT_FOUND", "Store not found");
      return c.json({ can_connect: [], code_until: null, link: null }, 200);
    }
    return c.json(await getPosLink(viewDeps(), actor(c), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${base}/deliverect/code`, tags, request: { params }, responses: { 200: { description: "Shown once; the owner enters it at Deliverect", ...json(DeliverectCode) } } }), async (c) => {
    c.header("Cache-Control", "no-store");
    const { deliverect } = pos();
    if (!deliverect) throw notSetUp();
    return c.json(await startDeliverectLink(deliverect.link, actor(c), c.req.valid("param").id, recent(c)), 200);
  });

  // On the board: "Cancel it in your POS too" → done (02 §10.9).
  app.openapi(createRoute({ method: "post", path: "/v1/merchant/orders/{id}/pos-canceled", tags, request: { params }, responses: { 200: { description: "Noted", ...json(TillCancelDone) } } }),
    async (c) => c.json(await markCanceledAtTill(services, actor(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: `${base}/square/connect`, tags, request: { params }, responses: { 200: { description: "Square's own page", ...json(PosLinkStart) } } }), async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await startSquareLink(deps(), actor(c), c.req.valid("param").id, { recentAuthAt: recent(c), french: c.get("merchant").user.locale === "fr-CA" }), 200);
  });

  app.openapi(createRoute({ method: "post", path: "/v1/merchant/pos/square/finish", tags, request: { body: json(FinishPosLinkBody) }, responses: { 200: { description: "Square said yes; next, the location", ...json(PosLinkFinished) } } }),
    async (c) => c.json(await finishSquareLink(deps(), actor(c), c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "get", path: `${base}/square/locations`, tags, request: { params }, responses: { 200: { description: "The seller's locations", ...json(PosLocations) } } }),
    async (c) => c.json(await listSquareLocations(deps(), actor(c), c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "post", path: `${base}/square/location`, tags, request: { params, body: json(ChoosePosLocationBody) }, responses: view }), async (c) => {
    const { id } = c.req.valid("param");
    await bindSquareLocation(deps(), actor(c), id, { locationId: c.req.valid("json").location_id, recentAuthAt: recent(c) });
    return c.json(await getPosLink(viewDeps(), actor(c), id), 200);
  });

  const taxes = { 200: { description: "Taxes at the till and what they mean here", ...json(PosTaxesView) } };
  app.openapi(createRoute({ method: "get", path: `${base}/taxes`, tags, request: { params }, responses: taxes }),
    async (c) => c.json(await getPosTaxes(pos().till, actor(c), c.req.valid("param").id), 200));
  app.openapi(createRoute({ method: "put", path: `${base}/taxes`, tags, request: { params, body: json(PosTaxChoices) }, responses: view }), async (c) => {
    const { id } = c.req.valid("param");
    await setPosTaxes(pos().till, actor(c), id, c.req.valid("json"), recent(c));
    return c.json(await getPosLink(viewDeps(), actor(c), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${base}/sync`, tags, request: { params }, responses: view }), async (c) => {
    const { id } = c.req.valid("param");
    await askForPosSync(pos().till, actor(c), id);
    return c.json(await getPosLink(viewDeps(), actor(c), id), 200);
  });

  app.openapi(createRoute({ method: "post", path: `${base}/tablet-only`, tags, request: { params }, responses: view }), async (c) => {
    const { id } = c.req.valid("param");
    await leavePos(pos().till, actor(c), id, recent(c));
    return c.json(await getPosLink(viewDeps(), actor(c), id), 200);
  });
}
