// Cards kept for paying from a chat (04 §9, 07 §8.4): /v1/me/cards. Same rules as the rest of /v1/me: a personal session,
// the caller's own data, never cached. No card number can be sent here; the browser gives it to the provider directly.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { CardForm, SaveCardBody, SavedCards, SetCardChatBody } from "@maple/contracts";
import { listSavedCards, openCardForm, removeSavedCard, saveCard, setCardChat } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { person } from "./account.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["account"];
const byId = z.object({ id: z.uuid() });
const ok = { 200: { description: "Their cards", ...json(SavedCards) } };

export function savedCardRoutes(app: App, services: ApiServices): void {
  const deps = services.commerce;

  app.openapi(createRoute({ method: "get", path: "/v1/me/cards", tags, responses: ok }),
    async (c) => c.json(await listSavedCards(deps, person(c).userId), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/me/cards/form", tags,
    responses: { 200: { description: "What the browser needs to show the payment company's card form", ...json(CardForm) } } }),
  async (c) => c.json(await openCardForm(deps, person(c)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/me/cards", tags, request: { body: json(SaveCardBody) }, responses: ok }),
    async (c) => c.json(await saveCard(deps, person(c), c.req.valid("json"), idempotencyKey(c)), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/me/cards/{id}/chat", tags, request: { params: byId, body: json(SetCardChatBody) }, responses: ok }),
    async (c) => c.json(await setCardChat(deps, person(c), c.req.valid("param").id, c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "delete", path: "/v1/me/cards/{id}", tags, request: { params: byId }, responses: ok }),
    async (c) => c.json(await removeSavedCard(deps, person(c).userId, c.req.valid("param").id), 200));
}
