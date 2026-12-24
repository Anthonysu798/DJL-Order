// Cards kept for paying from a chat (04 §9, 07 §8.4): /v1/me/cards. Same rules as the rest of /v1/me: a personal session,
// the caller's own data, never cached. No card number can be sent here; the browser gives it to the provider directly.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, FinishCardSetupBody, MockCardAction, SavedCards, SetCardChatBody, StartCardSetupResult } from "@maple/contracts";
import { asProviderError, finishCardSetup, listSavedCards, removeSavedCard, setCardChat, startCardSetup } from "@maple/core";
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

  app.openapi(createRoute({ method: "post", path: "/v1/me/cards/setup", tags,
    responses: { 200: { description: "What the browser needs to give a card to the payment company", ...json(StartCardSetupResult) } } }),
  async (c) => c.json(await startCardSetup(deps, person(c), idempotencyKey(c)), 200));

  app.openapi(createRoute({ method: "post", path: "/v1/me/cards", tags, request: { body: json(FinishCardSetupBody) }, responses: ok }),
    async (c) => c.json(await finishCardSetup(deps, person(c), c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "put", path: "/v1/me/cards/{id}/chat", tags, request: { params: byId, body: json(SetCardChatBody) }, responses: ok }),
    async (c) => c.json(await setCardChat(deps, person(c), c.req.valid("param").id, c.req.valid("json")), 200));

  app.openapi(createRoute({ method: "delete", path: "/v1/me/cards/{id}", tags, request: { params: byId }, responses: ok }),
    async (c) => c.json(await removeSavedCard(deps, person(c).userId, c.req.valid("param").id), 200));

  const driver = services.testCard;
  if (!driver) return;
  // Dev and tests only (PAYMENTS_ADAPTER=mock): plays the person typing one of three test cards.
  app.post("/v1/dev/mock-payments/card", async (c) => {
    const parsed = MockCardAction.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Expected { client_secret, card }");
    try {
      driver.simulateCardSetup(parsed.data.client_secret, parsed.data.card);
    } catch (error) {
      if (asProviderError(error)) throw new AppError("NOT_FOUND", "No such card setup");
      throw error;
    }
    return c.json({ ok: true }, 200);
  });
}
