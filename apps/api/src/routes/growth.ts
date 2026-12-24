// Credits, invitations and stamps of the signed-in person (M11 §4.4, §4.5): /v1/me/credits and /v1/me/invite. Before sign-in only the
// offer itself is readable; whether a code belongs to somebody is never said to a stranger.
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { AppError, ConfirmFriendPhoneBody, FriendPhoneBody, FriendPhoneSent, GrowthOffer, JoinInviteBody, JoinInviteResult, MyCredits, MyInvite } from "@maple/contracts";
import { confirmFriendPhone, hitSharedLimit, joinReferral, readMyCredits, readMyInvite, readOffer, sendFriendPhoneCode, type SharedLimit } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";
import { person } from "./account.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["credits"];

/** Trying codes, and asking for texts: a person needs a few, a script would need thousands. */
const JOIN_TRIES: SharedLimit = { name: "invite.join", max: 10, windowMs: 3_600_000 };
const PHONE_TRIES: SharedLimit = { name: "invite.phone", max: 20, windowMs: 3_600_000 };

export function growthRoutes(app: App, services: ApiServices): void {
  const deps = () => {
    if (!services.growth) throw new AppError("ORDERING_PAUSED", "Invitations are paused right now"); // no system login configured: fail closed
    return services.growth;
  };
  const guard = async (limit: SharedLimit, userId: string) => {
    const retry = await hitSharedLimit({ pool: services.pool }, limit, userId);
    if (retry !== null) throw new AppError("RATE_LIMITED", "Too many tries. Try again later.", { retry_after_s: retry });
  };
  const invite = { 200: { description: "The invitation page", ...json(MyInvite) } };

  app.openapi(createRoute({ method: "get", path: "/v1/growth/offer", tags, responses: { 200: { description: "What an invitation and a full stamp card give", ...json(GrowthOffer) } } }),
    async (c) => { c.header("Cache-Control", "public, max-age=60"); return c.json(await readOffer(deps()), 200); });
  app.openapi(createRoute({ method: "get", path: "/v1/me/credits", tags, responses: { 200: { description: "Balance, stamps and history", ...json(MyCredits) } } }),
    async (c) => c.json(await readMyCredits(deps(), person(c).userId), 200));
  app.openapi(createRoute({ method: "get", path: "/v1/me/invite", tags, responses: invite }), async (c) => c.json(await readMyInvite(deps(), person(c).userId), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/me/invite/join", tags, request: { body: json(JoinInviteBody) }, responses: { 200: { description: "Bound to the first link used", ...json(JoinInviteResult) } } }),
    async (c) => {
      idempotencyKey(c);
      const { userId } = person(c);
      await guard(JOIN_TRIES, userId);
      return c.json(await joinReferral(deps(), userId, c.req.valid("json").code), 200);
    });
  app.openapi(createRoute({ method: "post", path: "/v1/me/invite/phone", tags, request: { body: json(FriendPhoneBody) }, responses: { 200: { description: "Code sent by text", ...json(FriendPhoneSent) } } }),
    async (c) => {
      idempotencyKey(c);
      const { userId } = person(c);
      await guard(PHONE_TRIES, userId);
      const body = c.req.valid("json");
      return c.json(await sendFriendPhoneCode(deps(), userId, body.phone_e164, body.locale), 200);
    });
  app.openapi(createRoute({ method: "post", path: "/v1/me/invite/phone/confirm", tags, request: { body: json(ConfirmFriendPhoneBody) }, responses: invite }),
    async (c) => {
      idempotencyKey(c);
      const { userId } = person(c);
      await guard(PHONE_TRIES, userId);
      await confirmFriendPhone(deps(), userId, c.req.valid("json"));
      return c.json(await readMyInvite(deps(), userId), 200);
    });
}
